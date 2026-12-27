// How often do the gulls and crabs of the run catch her? Plays the run many times over at full speed, three ways:
//   walk   only holds W, straight for the sea
//   dodge  holds W and steps aside when a crab charges her or a gull's shadow is on her
//   still  stands where she is
//   tap4   walks, and once she is held taps Space about four times a second, not quite evenly, after a moment (tap3, tap5: so many times)
// and how often she is lost for good once something has her (the others never tap: held is lost).
// node tools/hunters.mjs --runs 20 [--base url] [--modes walk,dodge,still,tap3,tap4,tap5] [--traffic]   (--traffic: the four wheeler and the surfers too)
import { launch, args } from './pace.mjs';
const b = await launch(), p = await b.newPage(); await p.setViewport({ width: 640, height: 400 });
const seen = new Set(); p.on('pageerror', (e) => { const m = String(e.stack || e).slice(0, 300); if (!seen.has(m)) { seen.add(m); console.log(m); } });
await p.goto((args.base || 'http://localhost:4173') + '/?ch=1&nolock&mute&fresh&q=low'); await p.waitForFunction(() => window.game && game.chapter && !game.frozen, { timeout: 90000 }); await new Promise((r) => setTimeout(r, 2600));
for (const mode of (args.modes || 'walk,dodge,still,tap3,tap4,tap5').split(',')) {
  const R = await p.evaluate(async (mode, runs, traffic) => {
    const rate = mode.startsWith('tap') ? +mode.slice(3) : 0;
    const G = game, P = G.player, L = G.beachLife, C = G.chapter, T = { runs: 0, gullAt: 0, gullHit: 0, crabAt: 0, crabHit: 0, close: 0, secs: 0, two: 0, freeHit: 0, dropped: 0, gap: 1e9, gullLost: 0, crabLost: 0, lift: 0, traffic: 0 };
    const real = G.goto; let done = false; G.goto = (n) => { done = true; };
    const pop = C.popFree, V = G.parts.traffic; C.popFree = function (own) { if (!own && this.grab) T[this.grab.by + 'Lost']++; return pop.call(this, own); };
    if (V.set && !traffic) V.set('off');
    Object.defineProperty(C, 'peace', { get: () => false, set() {}, configurable: true }); // (no clutch in here, and yet the beach is not to fall asleep)
    G.paused = true; // (the page's own frames stop; this drives)
    const ui = G.ui.toast; G.ui.toast = () => {};
    for (let r = 0; r < runs; r++) {
      done = false; C.gone = false; C.t = 3; C.ready = true; C.dodges = 0; if (C.grab) C.letDown(); P.mercy = 0; P.sharp = 0; L.reset(); P.invuln = 0; P.aloft = 0; P.control = true; P.mode = 'land';
      P.placeAt(new P.pos.constructor((Math.random() - 0.5) * 24, 2, 55), Math.PI, 'land'); G.stats.dodges = 0;
      G.crowd.clear(); let was = null, lastEnd = -99, t = 0, side = 1, step = 0;
      const K = G.input.keys; K.clear();
      for (; t < 150 && !done; t += 1 / 60) {
        const mine = [...L.gulls, ...L.crabs].filter((h) => (h.target && h.target.player === P && ['hover', 'dive', 'threat', 'charge'].includes(h.state)) || (h.carry && h.carry.player === P));
        if (mine.length > 1) T.two++;
        K.clear();
        if (mode !== 'still') {
          K.add('KeyW'); P.aimYaw = Math.PI;
          const h = mine[0];
          // (a person sees it, thinks for a quarter of a second, and steps to the side it is not on)
          if (mode === 'dodge' && h && ((h.state === 'dive' && h.t > 0.25) || (h.state === 'charge' && h.t > 0.25))) { if (!step) { const x = h.state === 'dive' ? h.strike.x : h.pos.x; side = P.pos.x > x ? 1 : -1; } step = 1; K.add(side > 0 ? 'KeyD' : 'KeyA'); K.add('ShiftLeft'); K.delete('KeyW'); } else step = 0;
        }
        if (C.grab) { if (!was) { was = C.grab.by; T[was + 'Hit']++; if (P.t0) 0; T.gap = Math.min(T.gap, t - lastEnd); } const g = C.grab; if (rate && g.stage !== 'fall') { g.next ??= 0.35 + Math.random() * 0.5; if (g.t >= g.next) { g.next = g.t + (0.7 + Math.random() * 0.6) / rate; G.input.pressed.add('Space'); } } T.lift = Math.max(T.lift, C.grab.y); }
        else if (was) { was = null; lastEnd = t; }
        for (const h of mine) if (!h.counted && h.target && (h.state === 'dive' || h.state === 'charge')) { h.counted = true; T[L.gulls.includes(h) ? 'gullAt' : 'crabAt']++; }
        for (const h of [...L.gulls, ...L.crabs]) if (h.counted && !(h.state === 'dive' || h.state === 'charge')) h.counted = false;
        C.t += 1 / 60; G.time += 1 / 60; C.update(1 / 60); P.update(1 / 60, G.input); V.update(1 / 60); G.input.pressed.clear();
        if (mode === 'still' && t > 60) break;
      }
      T.runs++; T.secs += t; T.close += G.stats.dodges || 0;
      if (r % 4 === 3) await new Promise((q) => setTimeout(q));
    }
    G.input.keys.clear(); G.goto = real; G.ui.toast = ui; G.paused = false; C.gone = false; C.popFree = pop; delete C.peace; if (V.set) V.set('run');
    return T;
  }, mode, +(args.runs || 20), !!args.traffic);
  const pc = (a, b) => (b ? Math.round((a / b) * 100) + '%' : 'none');
  console.log(`${mode.padEnd(6)} ${R.runs} runs of ${(R.secs / R.runs).toFixed(0)} s · gulls came ${R.gullAt}, caught her ${R.gullHit} (${pc(R.gullHit, R.gullAt)}) · crabs came ${R.crabAt}, caught her ${R.crabHit} (${pc(R.crabHit, R.crabAt)}) · lost for good: gull ${pc(R.gullLost, R.gullHit)}, crab ${pc(R.crabLost, R.crabHit)} (${((R.gullLost + R.crabLost) / R.runs).toFixed(2)} a run, highest ${R.lift.toFixed(1)}) · best row of dodges ${(R.close / R.runs).toFixed(1)} · two at once in ${R.two} frames · shortest gap between grabs ${R.gap > 1e6 ? 'n/a' : R.gap.toFixed(0) + ' s'}`);
}
await b.close();
