// The night: falling stars and the living light in the waves
export default {
  falls: {
    every: 22, // one in so many seconds, somewhere inside them
    rare: 0.16, // the share of bright ones, that leave a trace
    sun: [-5, -9], // how far under the horizon the sun is when the first ones show, and when they are at their brightest
  },
  // the Milky Way: how bright on a dark night, and under a moon that stands high (there it is all but gone, as it really is)
  milky: { dark: 0.036, moon: 0.011, up: [0.02, 0.35] },
  glow: {
    sun: [-2.5, -6.5], // none above, all of it below
    moon: 0.12, dark: 0.085, // how strong, with a high moon and without one (against the moon it takes more to be seen)
    outing: 0.17, // on the night that is made for it (today/magic-glow.js)
    fade: 0.9, // seconds a stirred place goes on shining
    field: [13, 40], // how wide the square round her is that remembers, small and grown up
  },
};
