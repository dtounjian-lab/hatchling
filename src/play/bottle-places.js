// The sea's own bottles: ten places picked by hand, beside rock and iron that are the same at every picture quality, and
// what somebody off the freighter wrote in each. at: where it lies [x, z]. cam: where its old brown picture was taken from
// and what it looks at (node tools/bottle-test.mjs <base> places takes all ten again).
export const SEA_PLACES = [
  { id: 'arch', at: [-46, -227.48], cam: [-55.17, -7.97, -225.02, -46, -10.13, -230.63], area: 'Somewhere on the far reef', by: "The ship's cook", line: 'I said this would float. It does not. I owe Walter a dollar' },
  { id: 'lane', at: [-17.19, -107.51], cam: [-26.36, -5.53, -109.97, -15.89, -7.81, -108.85], area: 'Somewhere on the near reef', by: 'Walter', line: 'The cook owes me a dollar. Remind him if you see him' },
  { id: 'step', at: [-26.49, -201.61], cam: [-28.95, -6.74, -192.44, -30.8, -8.43, -202.95], area: 'Somewhere on the near reef', by: 'The night watch', line: 'Six years I have written to nobody. It is nice to finally meet you' },
  { id: 'heads', at: [-126.95, -353.81], cam: [-126.95, -12.51, -344.31, -128.29, -14.2, -354.11], area: "Somewhere on the reef's south end", by: 'The second mate', line: 'The captain says there is no treasure here. He also said the soup was fine' },
  { id: 'gully', at: [-171.18, -393.52], cam: [-171.18, -10.1, -384.02, -172.57, -13.42, -393.56], area: "Somewhere on the reef's south end", by: 'The cabin boy', line: 'I put a wish in here too. You can have it, I already got mine' },
  { id: 'wall', at: [108.02, -184.69], cam: [108.02, -6.24, -175.19, 106.47, -9.87, -185.98], area: "Somewhere on the reef's north end", by: "The ship's cook", line: 'Never trust a pelican. He knows what he did' },
  { id: 'knuckle', at: [195.53, -285.62], cam: [200.28, -2.99, -293.84, 198.05, -4.98, -284.36], area: "Somewhere on the reef's north end", by: 'The radio man', line: 'You looked in every other place first, did you not? So did I' },
  { id: 'brink', at: [-49.19, -539.07], cam: [-49.19, -18.58, -529.57, -51.65, -22.49, -541.17], area: 'Somewhere near the trench', by: "The ship's cook", line: 'Dropped my good spoon down this hole. If it ever comes up, it is mine' },
  { id: 'rudder', at: [40.6, -694.44], cam: [50.1, -30.77, -694.44, 40.97, -30.48, -693.14], area: 'Somewhere round the wreck', by: 'The helmsman', line: 'For the record, it was like this when I got here' },
  { id: 'chain', at: [98.96, -645.97], cam: [98.96, -25.09, -636.47, 96, -30.97, -646.65], area: 'Somewhere round the wreck', by: 'The captain', line: 'If you have somebody to show this to, you did better than most of us' },
];
const PICS = import.meta.glob('./bottle-sea-*.jpg', { eager: true, query: '?url', import: 'default' });
export const seaPicture = (id) => PICS[`./bottle-sea-${id}.jpg`] || null;
