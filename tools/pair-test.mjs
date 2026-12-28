// What two of them have in common: one trapped turtle, one sky, one word about where the other one is. The real classes in node, seconds.
//   node tools/pair-test.mjs [--part ridley,nets,...]
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; }, J = JSON.stringify; let failed = 0;
const only = arg('part', ''), part = (n) => !only || only.split(',').includes(n);
const check = (n, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info ? `  (${info})` : ''}`); };
const { load, two, game, any, player, vite } = await import('./stub-game.mjs'), THREE = await import('three');
const tap = (G) => Object.defineProperty(G.input, 'action', { configurable: true, get: () => { const on = G.tapped; G.tapped = false; return !!on; } });
const see = (T) => T.sides.forEach((G, i) => { const Q = T.sides[1 - i].player, q = G.players[1]; q.pos.copy(Q.pos); q.entangled = Q.entangled ? {} : null; });

if (part('ridley')) {
  const at = (G, y = -10) => { const R = G.chapter.rescue; G.player.pos.set(R.pos.x + 3, y, R.pos.z - 2); G.player.vel.set(0, 0, 0); };
  const start = async () => { const T = two({ at: [6, 6], full: [6] }); T.sides.forEach(tap); await T.run(1); return T; }, st = (T) => T.sides.map((G) => [G.chapter.rescue.state, G.chapter.rescue.taps]);
  { const T = await start(); let n = 0; await T.run(6, (t, s) => { at(T.ann); T.bea.player.pos.set(60, -10, -600); if (Math.floor(s * 2) > n && n < 8) { n++; T.ann.tapped = true; } });
    check('one tears her free, and she is free for both', J(st(T)) === '[["free",8],["free",8]]' && T.ann.stats.rescued === true && T.bea.stats.rescued !== true, J([st(T), T.ann.ui.toasts, T.bea.ui.toasts]));
    check('   and both know who it was', T.ann.ui.toasts.some((t) => /^You freed/.test(t)) && T.bea.ui.toasts.some((t) => /^Ann freed/.test(t)) && !/Free/.test(T.bea.ui.objective)); }
  { const T = await start(); let n = 0, t0 = 0; await T.run(6, (t, s) => { T.sides.forEach((G) => at(G)); if (Math.floor(s * 2) > n) { n++; T.ann.tapped = T.bea.tapped = true; } if (!t0 && T.ann.chapter.rescue.state === 'free') t0 = s; });
    check('both pull: half the time', t0 > 1.9 && t0 < 2.4 && st(T).every((q) => q[0] === 'free') && T.sides.every((G) => G.ui.toasts.some((t) => /^Together/.test(t)) && G.stats.rescued === true), J([+t0.toFixed(1), T.ann.ui.toasts, T.bea.ui.toasts])); }
  { const T = await start(); let n = 0; await T.run(3, () => { at(T.bea); T.ann.player.pos.set(60, -10, -600); if (n < 3) { n++; T.bea.tapped = true; } }); const three = J(st(T)); await T.run(20, () => { at(T.bea); if (n < 8) { n++; T.bea.tapped = true; } }); const gone = J(st(T));
    T.bea.change(6); await T.run(1); const again = J(st(T)); check('begun by one it stands so for both, and whoever loads the game again finds her gone as she left her', /3.*3/.test(three) && /gone.*gone/.test(gone) && again === gone, J([three, gone, again])); }
  { // (the line was down: this one has done more than the one who tells of the world knows)
    const T = await start(); T.bea.chapter.rescue.taps = 5; await T.run(1); const five = J(st(T)); T.bea.chapter.loose(); await T.run(1); check('what was done while the line was down counts too', /5.*5/.test(five) && st(T).every((q) => q[0] === 'free'), J([five, st(T)])); }
}

await vite.close(); console.log(failed ? `${failed} FAILED` : 'ALL PASS'); process.exit(failed ? 1 : 0);
