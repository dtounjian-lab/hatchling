// How long two people need to pull the six pack ring apart, by how well they keep the beat: plain numbers, no graphics.  node tools/ring-sim.mjs
import { Pull, beatAt } from '../src/play/sixpack-pull.js';
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(6.2832 * Math.random());
// (sd: how far off the beat a press is, skip: how often a beat is missed, mash: presses at a rate of their own)
const who = { 'both good': [{ sd: 0.07, skip: 0.03 }, { sd: 0.07, skip: 0.03 }], 'both so so': [{ sd: 0.15, skip: 0.12 }, { sd: 0.15, skip: 0.12 }], 'both poor': [{ sd: 0.3, skip: 0.25 }, { sd: 0.3, skip: 0.25 }], 'one good, one mashes': [{ sd: 0.07, skip: 0.03 }, { mash: 3 }], 'both mash': [{ mash: 3 }, { mash: 3.4 }], 'one good, one asleep': [{ sd: 0.08, skip: 0.05 }, { skip: 1 }] };
for (const [name, two] of Object.entries(who)) {
  const secs = [], pulls = [];
  for (let n = 0; n < 1000; n++) {
    const ev = []; two.forEach((p, s) => { if (p.mash) for (let t = Math.random() * 0.3; t < 90; t += (1 / p.mash) * (0.8 + 0.4 * Math.random())) ev.push([t, s]); else for (let k = 0; k < 110; k++) if (Math.random() > p.skip) ev.push([Math.max(0, beatAt(k) + gauss() * p.sd), s]); });
    ev.sort((a, b) => a[0] - b[0]); const P = new Pull(); let end = 90; for (const [t, s] of ev) if (P.heave(s, t).snap) { end = t; break; } secs.push(end); pulls.push(P.n);
  }
  secs.sort((a, b) => a - b); console.log(name.padEnd(22), `half within ${secs[500].toFixed(1)} s, nine in ten ${secs[900].toFixed(1)} s, quickest ${secs[0].toFixed(1)} s, ${Math.round(pulls.reduce((a, b) => a + b) / 1000)} pulls`);
}
process.exit(0);
