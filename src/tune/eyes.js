// Numbers that decide how it is to look through her own eyes (V): player/eyes.js. Part of TUNE (tuning.js). Lengths are shares of her size
export default {
  eyes: {
    fov: 74, dash: 5, speed: 2, // how wide she sees (up and down, degrees), and how much wider in a dash and at full speed
    glide: 0.33, out: 0.7, back: 0.6, // seconds: V, out of her eyes for a film or for the lens of somebody else, and back into them
    arc: 0.34, // how high over her shell the lens goes on the way
    cut: 7, // a film that is already this far away (and three meters) is simply there, instead of a flight across the sea
    at: [0.19, -0.1], chin: [0.22, 0.3], // where the lens is, from the middle of her head: up, and along the line she looks. Looking down at herself she draws her head back, and up
    keys: 9, lag: 0.22, // turned by the keys, the view follows this fast, and is never further behind than this (radians). The hand on the mouse is never late
    tip: 0.45, // out of the water, how much of her arc the view goes along with
    shake: 0.3, // how much of what shakes the lens behind her is felt in here, in the water
    over: [0.05, 0.1], under: [0.06, 0.07], // over the water and under it: so much room at least, and so much more for each length of hers
    soon: [0, 0.15, 0.3, 0.5], // the waves it knows of ahead (seconds)
    dive: -0.3, // looking down further than this (radians) she means to go under
    rise: [0.2, 0.14], // the water lets go of her back when her middle is this near to it (lengths, meters: whichever is more)
    sink: [0.5, 0.3], hold: 5.5, wave: 0.35, // she is under when it is deeper than this and has not let go of her for so many seconds, or at once so much deeper
    room: [0.05, 0.05], // so much room to rock and coral
    // her front flippers, as they come into view: where they start from, seen from the lens (to the side, up, ahead). Then [out from straight ahead, up, turned about their length], radians:
    // reaching, at the end of the pull, between two strokes, gliding, and out of sight
    root: [0.5, -0.33, 0.15],
    reach: [-0.12, 0.33, 0.1], sweep: [0.72, -0.42, 0.55], wait: [0.33, -0.05, 0.2], glides: [0.5, -0.09, 0.3], away: [2.3, -0.5, 0.2],
    // the games that need to see her from behind: there V waits until they are over
    behind: ['breach', 'whale', 'crabs', 'hide', 'sweep', 'slab', 'cove', 'octopus', 'keepaway'],
  },
};
