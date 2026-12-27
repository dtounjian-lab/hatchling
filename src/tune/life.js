// Numbers that decide how it feels: the gathering, her mate, nesting, the outro, the glow. Part of TUNE (tuning.js)
export default {
  // from fully grown to the change of chapter: the five who come for her, and the place they swim to
  meet: {
    five: 14, // how far ahead of her they stay
    from: 30, // and how far behind her they come from
    wait: 25, // farther behind than this, and they circle until she comes
    here: 40, // this near the meeting place the years go by
    stay: 7, // seconds she stays there, with the drop still on the compass, until that lets her be
    calm: 1.2, // seconds she must have been free of everything else before "fully grown" is said
  },
  // leading the school
  school: {
    n: 36, wait: 12, group: 8, // how many there are, how many wait for her, and how many are in each lost group
    call: 26, calls: 2, gap: 0.9, // how far a call carries, how many bring a group, and the seconds between two of them
    both: 1, // for two: calls this close together (seconds) bring them at once
    alone: 100, near: 40, // seconds after which the next lost group finds its way by itself, and how near to one somebody must be that it holds back
    river: 14, reach: 13, // how fast the river runs, and how far from its middle it still carries her
    gate: 6.5, // half as wide as a gate
    apart: 45, fetch: 45, await: 25, // farther than this from the others a current takes her to them, how strong it is, and the seconds they wait for her at the end of the river
    dim: { tiger: [-0.7, -0.22], end: [-1.1, -0.3] }, // on High and Medium: how far light and haze step back for the shark, and as they rise
    nettle: 6, // seconds until whoever swam into the nettles is back
    tight: 0.8, hold: 4, rest: 2.5, // seconds to draw them close, how long they stay so, and how long before they can again
    circle: 32, warn: 3, turn: 2.2, run: 1.5, // the tiger: how wide it circles, and the seconds it circles, turns in and runs
    passes: 3, most: 5, back: 7, // passes that must be held, passes at most, and seconds until a scattered school is together
    face: 70, // degrees: how nearly she must face it
  },
  // her mate: six who come to her, and the dance
  mate: {
    ring: 13.5, near: 3.1, leave: 4.5, hold: 1, // how wide a ring they swim, how near (in her own lengths) one stops for her and at how far he goes on, seconds of Space to choose him
    beat: 1.15, slow: 1.7, // seconds from beat to beat, and at the end of the last movement
    good: 0.17, ok: 0.32, // seconds: how near the beat is together, and how near is nearly
    wait: 20, goes: 45, // for two: seconds after which she may dance without waiting, and after which the dance begins by itself
    drift: 13, // seconds they drift together
    dim: { side: [-0.5, -0.12], under: [-1.4, -0.3] }, // on High and Medium: how far light and haze step back for them, from the side and against the sun
  },
};
