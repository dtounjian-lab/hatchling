// The larger systems that hang on the game from outside. Each lives in a file of its own and main.js knows none of them by name.
//   static id           its name: game.parts.<id>, and the address of its words to the other window
//   constructor(game)   made with the world, before the title: only plain things here
//   async load(tier)    behind the title, with the rest of the sea (loadSea): meshes, textures. Whatever is made here is built before play.
//                       NOTHING may be made or added to the scene later than this. No lights, ever: borrow game.jellyLamps
//   update(dt)          every frame of play, after the chapter and before the lens
//   late(dt)            every frame of play, after everything, the lens too
//   onChapter(i, soft)  a chapter has just begun
//   hear(k, data, from) a word from the other window. say(k, data) sends one, and hears it here at once
//   rest()              back to the title, into a game or the results: put everything away
import { BeachTraffic } from '../creatures/beachTraffic.js';
import { Patrol } from '../creatures/patrol.js'; // [life2]
import { Beachcomb } from '../play/beachcomb.js';
import { JellyRide } from '../play/jelly-ride.js';
import { Way } from '../chapters/way.js';
import { SeaGlow } from '../today/seaGlow.js';
import { ShootingStars } from '../world/shootingStars.js';
import { Tangle } from '../creatures/ghostNet.js';
import { Eyes } from '../player/eyes.js';

const KINDS = [BeachTraffic, Patrol, Beachcomb, JellyRide, SeaGlow, ShootingStars, Tangle, Eyes, Way]; // (Way last: it has the last word on where the compass points)

export class Parts {
  constructor(game) {
    this.list = [];
    for (const K of KINDS) { const p = new K(game); this.list.push(p); this[K.id] = p; }
  }
  each(fn, ...a) { for (const p of this.list) if (p[fn]) { try { p[fn](...a); } catch (e) { if (!p.broke) { p.broke = true; console.error(`part ${p.constructor.id}, ${fn}`, e); } } } }
  async load(tier) { for (const p of this.list) if (p.load) { try { await p.load(tier); } catch (e) { console.warn(`part ${p.constructor.id} did not load`, e); } } }
  hear(d, from) { const p = d && Object.hasOwn(this, d.p) && this[d.p]; if (p && p.hear) p.hear(d.k, d, from); }
}
