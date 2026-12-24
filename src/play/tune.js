// The numbers of the games for two, in one place, so they can be changed after somebody has played them.
// (each game reads its own block)

export const RACE = {
};

export const KEEP = {
};

export const BREACH = {
};

export const HIDE = {
  at: [2, -126], radius: 26, // the patch: open sand with reef on three sides
  hide: 12, // seconds to find a disguise while the other keeps her eyes shut
  seek: 70, // seconds to be found in, each way
  show: 4.2, dark: 1, // the reveal, then the lights out while everything is scattered afresh
  extras: 24, // things standing about. Whoever hides crawls under one of them
  taps: 5, soloTaps: 6, dizzy: 1.5,
  reach: 7, // how near a turtle has to be to tap a thing
  become: 3.4, // how near she has to be to become one
  scuttle: 3.3, // how fast a coral runs
  pass: 5, passOut: 7.5, bank: 3, // swum past within `pass` and gone again beyond `passOut`: so many seconds banked
  giggle: [20, 40, 60],
  cramp: 22, crampFor: 3, away: 5, // so long in one spot, then so long to get `away` from it, or it pops off
  solo: 100, octopi: 3, // alone: the clock, and how many of them there are
  // where a thing may stand: clear sand, x and z in turn (both windows draw the same ones from it)
  sites: [5.2,-147.4,20.5,-113.7,-2.8,-118.5,-0.1,-148.7,-0.9,-137.1,5.3,-115.9,-4.8,-134.8,5.9,-123.2,21.0,-122.2,-10.2,-139.2,-7.4,-127.7,12.4,-133.3,10.9,-117.7,24.4,-129.1,-16.1,-139.2,11.3,-125.0,8.4,-108.8,-8.7,-119.3,-0.9,-129.1,-15.3,-119.9,5.5,-128.5,14.7,-112.6,7.5,-133.9,-1.6,-123.0,5.7,-138.4,-9.7,-131.8,-5.0,-146.9,-4.1,-140.4,19.8,-131.4,-14.0,-134.9,8.6,-143.9,18.2,-118.7,-12.5,-123.6,-6.2,-123.1,0.8,-115.6,4.0,-142.5,14.9,-128.3,8.9,-113.3,-0.7,-143.4,-9.0,-143.9,2.7,-132.3,15.8,-122.6,16.1,-136.2,1.7,-111.0,13.3,-108.4,19.8,-127.0,2.4,-120.5,23.3,-117.4,23.1,-134.7,9.8,-129.6,-4.8,-114.5],
  // ... and one place close beside each of those, for the first `pairs` of them
  beside: [2.9,-147.1,18.2,-112.6,-5.1,-118.2,1.0,-146.4,1.3,-136.3,5.7,-118.3,-4.1,-132.3,3.5,-124.2,23.1,-123.2,-8.8,-137.3,-5.2,-127.6,11.2,-135.5,9.4,-119.6,24.1,-126.7,-15.2,-141.4,9.8,-123.0,6.0,-107.7,-7.8,-117.0,0.8,-127.1,-14.3,-117.4,3.1,-127.3,15.5,-114.7,9.6,-135.3,-1.5,-125.4,3.6,-137.2,-7.5,-131.5,-4.3,-144.4,-6.0,-139.0,19.1,-133.7,-11.9,-135.6,10.6,-144.8,16.5,-116.9,-10.3,-124.5,-8.6,-123.2,0.6,-117.8,2.6,-144.3,16.5,-126.2,10.9,-112.4,0.0,-141.3,-10.9,-145.0,3.2,-134.4,14.9,-120.1,17.6,-134.5,4.3,-111.0,11.7,-110.3,21.9,-125.6,4.8,-119.2,21.8,-119.1,20.7,-134.9,8.6,-127.3,-6.0,-116.9], pairs: 7,
};
