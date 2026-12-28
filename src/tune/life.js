// Numbers that decide how it feels: the gathering, her mate, nesting, the outro, the glow. Part of TUNE (tuning.js)
export default {
  // [life2] the way in through the breakers, heavy with eggs
  surfIn: {
    top: 3, // how fast she swims by herself: slower than any wave (5.2)
    at: [0, -0.6, -64], first: -43, real: 0.72, // where she comes in from the open sea, about, and where the first wave comes up to her if she swims for the beach at once: there it lifts her, and it breaks a second or two later. Farther out than `real` (a share of its full height) it only carries her along a little, and is not spoken of
    from: 0.4, gain: 0.074, lose: 0.06, // her strength, 0 to 1: at first, for every second in the best of a wave, and for a tumble (the first one costs nothing)
    catch: 0.09, far: 0.5, draw: 1.8, face: 0.045, // a wave takes her this near (share of a wave), draws her toward it from this far, and carries her so far down its face
    near: 0.65, lift: 9, // only this near to the surface (in sizes of hers) a wave takes her, and how gently she rises to there while she swims for the beach
    slide: 5.4, // how fast she steers along it
    lead: 3.4, best: 4.7, wide: 5.6, lost: 9.5, // how far ahead of the foam she is at first, where she stays if she holds the key, how wide the best of it is, and how far ahead the wave lets go of her
    pace: [1.4, 3.1], ease: 0.4, // how fast the foam runs along the crest: on her first wave, and from the fifth on. (ease: and so much farther ahead of it she is at first, on that first one)
    together: 6, // for two: this near to each other on the same wave both earn double
    out: 0.42, // she is on her feet when the water is shallower than this share of her
  },
  // the nest
  laying: {
    under: 0.65, // how far the middle of the hole lies behind the end of her shell, in widths of its mouth (she lays from under her tail)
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
  // from fully grown to the change of chapter: the five who come for her, and the place they swim to
  meet: {
    five: 14, // how far ahead of her they stay
    from: 30, // and how far behind her they come from
    wait: 25, // farther behind than this, and they circle until she comes
    here: 40, // this near the meeting place the years go by
    waits: 3, // seconds she stays there until the other one is told that she waits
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
    passes: 3, most: 5, back: 5, flee: 2, // passes that must be held, passes at most, seconds until it comes again after it broke through, and until those it drove apart are on their way back (they stay in sight: for six seconds there was nothing but blue)
    early: 0.35, // letting go of Space so many seconds before the ring closes still counts
    face: 70, // degrees: how nearly she must face it
  },
  // her mate: six who come to her, and the dance
  mate: {
    ring: 13.5, near: 3.1, sees: 5, leave: 5.2, hold: 1, // how wide a ring they swim, how near (in her own lengths) one comes to her side, at how far if she swims straight at him, and at how far he goes on; seconds of Space to choose him
    press: 0.7, read: 1.6, off: 3.4, // W, pressed anew once his card is there and held for so many seconds: he goes, but not before the card has been there for so long. And for so long he swims off to his own side before he goes on round the ring
    stay: 7, join: 3, calm: 0.62, // seconds he keeps up with her if she has had W down all the time, seconds he has to come up beside her first, and how fast she swims with him (a share of her own pace)
    other: 0.7, sure: 0.9, // another one takes his place on the screen only if he is nearer by so much (in her own lengths) for so many seconds
    beat: 1.15, slow: 1.7, // seconds from beat to beat, and at the end of the last movement
    good: 0.17, ok: 0.32, // seconds: how near the beat is together, and how near is nearly
    wait: 20, goes: 45, // for two: seconds after which she may dance without waiting, and after which the dance begins by itself
    drift: 13, // seconds they drift together
    dim: { side: [-0.5, -0.12], under: [-1.4, -0.3] }, // on High and Medium: how far light and haze step back for them, from the side and against the sun
  },
};
