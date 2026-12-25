// What the octopus does with a hat. Each piece is a list of moments for OctopusActor.act(), the same in both windows.
//
//   tryOn   takes it, looks at it, looks at you, looks at it. Puts it on. His skin says how near it is, the signs above him
//           why. Then the verdict, and it flies
//   AT      the moments the game itself waits for, in seconds from the start
import * as THREE from 'three';

export const AT = { on: 1.72, skin: 1.86, sign: 2.12, every: 0.27, word: 3.0, fling: 4.0, land: 4.55, keep: 3.95 };
export const COLD = ['cold', 'cool', 'warm', 'hot'];
const spot = () => new THREE.Vector3(), HOLD = spot(), BACK = spot(), OUT = spot(), ROLL = spot();
const said = {}; // (never the same business twice running)

// o: { node, from (where the hat is now, live), eyes (whoever brought it, live), score 0..3, right, name, light(i), say(text, kind), fling(node), keep(), late }
export function tryOn(A, o) {
  const h = A.hand(o.from), other = h === 0 ? 7 : 0, q = A.arm[h].side, L = [];
  const at = (t, fn) => L.push([t, fn]);
  at(0, () => { A.look(o.from); A.face('keen'); A.arms('hips', [other]); A.reach(h, o.from, 13); A.to.lean = 0.12; A.voice('hm'); });
  at(0.42, () => { A.carry(o.node, h); A.reach(h, A.local(q * 1.05, 2.5, 1.35, HOLD), 9); A.look(A.thing); A.voice('pop'); A.to.lean = 0; });
  // at you
  at(0.86, () => { A.face('flat'); A.look(o.eyes); });
  // at the hat
  at(1.2, () => { A.face('stare'); A.look(A.thing); });
  at(1.42, () => { A.reach(h, A.above, 14); A.to.lift = -0.08; });
  at(AT.on, () => { A.wear(o.node); A.reach(h, null); A.arms('hips', [h]); A.to.lift = 0; A.voice('slap'); A.face('roll'); A.look(A.above); });
  at(AT.skin, () => { A.mood(COLD[o.score]); A.voice('skin'); });
  for (let i = 0; i < 3; i++) at(AT.sign + i * AT.every, () => o.light(i));
  if (o.right) {
    // it takes him a moment to believe it
    at(AT.word - 0.12, () => { A.face('wide'); A.to.lift = 0.22; A.arms('flinch'); A.look(o.eyes); A.gasp = 1; });
    at(AT.word + 0.12, () => { A.voice('oh'); o.say('...oh', 'good'); });
    at(AT.keep, () => o.keep());
  } else {
    const list = [[scorn, shudder], [slowNo, deadpan], [closer], [almost]][o.score], k = ((said[o.score] ?? Math.floor(Math.random() * 2)) + 1) % list.length; said[o.score] = k;
    list[k](A, o, at, h, q);
    // off it comes, and away
    at(AT.fling - 0.62, () => A.reach(h, A.above, 18));
    at(AT.fling - 0.36, () => { A.carry(o.node, h); A.reach(h, A.local(q * 1.5, 4.1, -1.1, BACK), 13); A.face('stare'); A.look(o.eyes); A.to.lean = -0.14; });
    at(AT.fling - 0.06, () => { OUT.copy(o.eyes).sub(A.group.position); OUT.y += 1; A.reach(h, OUT.normalize().multiplyScalar(3.2).add(A.group.position).setY(A.group.position.y + 3), 22); A.to.lean = 0.2; A.voice('whip'); });
    at(AT.fling, () => o.fling(A.drop()));
    at(AT.fling + 0.45, () => { A.reach(h, null); A.to.lean = 0; A.to.roll = 0; A.arms('cross', [0, 7]); A.arms('drape', [1, 3, 4, 6]); A.arms('curl', [2, 5]); A.face('flat'); });
    at(AT.fling + 1.4, () => { A.look(null); A.voice('huff'); A.puff(5); });
  }
  A.act(L); if (o.late > 0) A.scriptT = o.late;
}

// ---- nothing about it is right
const thing = (o) => (/sandwich|bucket|kettle|plunger|colander/i.test(o.name) ? `That is a ${o.name.toLowerCase().replace('cheese ', '').replace('tin ', '')}` : 'No');
function scorn(A, o, at) {
  at(AT.word - 0.15, () => { A.face('narrow'); A.look(o.eyes); A.to.lean = 0.14; });
  at(AT.word, () => { o.say(thing(o), 'bad'); A.voice('huff'); A.puff(6); A.no(0.8, 1); });
}
function shudder(A, o, at) {
  at(AT.word - 0.2, () => { A.shiver = 1; A.face('narrow'); A.arms('flinch', [1, 2, 5, 6]); });
  at(AT.word, () => { o.say(thing(o), 'bad'); A.voice('no'); A.look(o.eyes); });
  at(AT.word + 0.35, () => { A.arms('drape', [1, 2, 5, 6]); });
}
// ---- one thing is
function slowNo(A, o, at) { at(AT.word - 0.2, () => { A.face('flat'); A.look(o.eyes); }); at(AT.word, () => { A.no(1, 1.5); o.say('No', 'bad'); A.voice('no'); }); }
function deadpan(A, o, at) {
  at(AT.word - 0.3, () => { A.face('stare'); A.look(o.eyes); A.arm[A.hand(o.eyes) === 0 ? 7 : 0].tapOn = 1; });
  at(AT.word, () => { A.blink = 1; A.blinkT = 3; o.say('No', 'bad'); A.voice('no'); });
  at(AT.word + 0.3, () => { A.arm[0].tapOn = A.arm[7].tapOn = 0; });
}
// ---- two
function closer(A, o, at, h, q) {
  at(AT.word - 0.25, () => { A.to.roll = q * 0.3; A.face('keen'); A.look(A.local(-q * 2, 5.5, 4, ROLL)); A.arms('up', [q > 0 ? 6 : 1]); }); // (he considers it)
  at(AT.word, () => { o.say('Closer', 'good'); A.voice('closer'); });
  at(AT.word + 0.35, () => { A.to.roll = 0; A.look(o.eyes); A.face('flat'); A.arms('drape', [1, 6]); });
}
// ---- everything, and still it is not the one
function almost(A, o, at) {
  at(AT.word - 0.3, () => { A.face('wide'); A.gasp = 0.8; A.look(o.eyes); });
  at(AT.word, () => { o.say('So close', 'good'); A.voice('closer'); A.face('narrow'); A.to.lean = 0.16; });
}

// he has it, and he knows it
export function bliss(A, eyes) {
  A.act([
    [0, () => { A.mood('bliss', 1.5); A.face('bliss'); A.voice('sigh'); A.puff(9, 0.8); A.arms('hug'); A.to.lift = -0.22; A.to.fat = 0.5; }],
    [0.4, () => { A.puff(7, 0.6); A.to.roll = 0.16; }], [0.7, () => { A.puff(6, 0.5); A.to.roll = -0.14; A.to.fat = 0; }],
    [0.95, () => { A.to.roll = 0; A.to.lift = 0; A.face('soft'); A.look(eyes); A.arms('drape'); A.arms('cross', [0, 7]); }],
    [1.0, () => { A.script = null; A.greet(eyes); }],
  ]);
}
// both of them have had their chance
export function giveUp(A, eyes) { A.act([[0, () => { A.face('flat'); A.look(eyes); A.voice('sigh', 0.7); A.puff(8, 0.7); }], [0.9, () => { A.mood('huff'); A.to.lift = -1.05; A.arms('curl'); A.voice('huff'); }], [2.4, () => { A.to.lift = -0.42; }]]); }

// alone with himself: small things he does while nobody brings him anything
const IDLE = [
  (A) => [[0, () => { A.arm[1].tapOn = 1; }], [2, () => { A.arm[1].tapOn = 0; }]],
  (A) => [[0, () => { A.face('roll'); A.look(A.above); }], [0.9, () => { A.look(null); A.face('flat'); }]],
  (A) => [[0, () => { A.voice('huff', 0.5); A.puff(5); A.to.lean = 0.08; }], [0.6, () => { A.to.lean = 0; }]],
  (A) => [[0, () => { A.arms('hips', [0, 7]); A.face('stare'); }], [2.6, () => { A.arms('cross', [0, 7]); A.face('flat'); }]],
  (A) => [[0, () => { A.to.lift = -0.3; }], [1.6, () => { A.to.lift = 0; }]],
  (A) => [[0, () => { A.arms('lie', [2]); A.arms('up', [6]); }], [1.8, () => { A.arms('curl', [2]); A.arms('drape', [6]); }]],
];
let last = -1;
export function fidget(A) { let i; do i = Math.floor(Math.random() * IDLE.length); while (i === last); last = i; A.act(IDLE[i](A)); }
