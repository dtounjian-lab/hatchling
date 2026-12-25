// Does hiding shake off a shark? A shark sees her, the warning comes, and she does one of three things, by the real keys: swims on, goes
// down to the bed and stays low, or goes up into the weed.   node tools/turn.mjs node tools/shark-hide.mjs --base http://localhost:8796 [--n 8]
// Counts the bites within twenty seconds of the warning, and how long until it has lost her.
import { launch, args } from './pace.mjs';
const base = args.base || 'http://localhost:8796', N = +(args.n || 8), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await launch(), p = await b.newPage(); await p.setViewport({ width: 640, height: 400 });
await p.goto(`${base}/?ch=3&g=0.2&nolock&mute&fresh&q=low&sp=loggerhead`, { waitUntil: 'load' });
await p.waitForFunction(() => window.game && game.state === 'play' && game.chapter && !game.frozen && (game.ui.fadeValue || 0) === 0, { timeout: 120000 });
await p.evaluate(() => {
  const P = game.player, V = P.pos.constructor; window.S = { V, bites: 0, on: false, away: 0, said: [] };
  const t0 = game.ui.toast.bind(game.ui); game.ui.toast = (m, k) => { if (/shark|Bitten|lost her/i.test(m)) S.said.push([+game.time.toFixed(1), m]); t0(m, k); };
  S.log = []; const f = () => { requestAnimationFrame(f); if (!S.on) return; if (!S.log.length || game.time - S.log[S.log.length - 1][0] > 0.35) S.log.push([+game.time.toFixed(2), S.s.state, +S.s.stateT.toFixed(1), +S.s.pos.distanceTo(P.pos).toFixed(1), +P.pos.y.toFixed(1), P.hidden ? 1 : 0, +(S.s.blind || 0).toFixed(1), +S.s.pos.y.toFixed(1)]); P.growth = S.g; P.breath = 1; P.entangled = null; game.wreck && (game.wreck.quiet = true); if (P.health < P.maxHealth - 5) { S.bites++; P.health = P.maxHealth; } }; requestAnimationFrame(f);
});
let bad = 0;
for (const [where, type, g, x, y, z] of [['reef', 'reef', 0.2, 30, -5, -300], ['weed', 'reef', 0.33, 60, -10, -600], ['open', 'tiger', 0.68, 30, -14, -860]].filter((q) => !args.where || q[0] === args.where)) {
  for (const does of (args.does ? [String(args.does)] : ['swims on', 'down', 'up'])) {
    let bites = 0, lost = [], told = 0, ys = [];
    for (let i = 0; i < N; i++) {
      await p.evaluate(({ type, g, x, y, z, i }) => {
        const P = game.player, a = i * 2.4; S.g = P.growth = g; P.placeAt(new S.V(x + i * 3, y, z), i, 'swim'); game.rig.snap(P); P.health = P.maxHealth; P.invuln = 0;
        for (const s of game.sharks) { s.state = 'patrol'; s.stateT = 0; s.cool = 1e9; s.pos.y = -60; }
        const s = S.s = game.sharks.find((q) => q.type === type); s.home.set(x, y, z); s.range = 60; s.pos.set(x + i * 3 + Math.sin(a) * s.T.len * 2.6, y - 1, z + Math.cos(a) * s.T.len * 2.6); s.yaw = a + Math.PI; s.cool = 0; s.blind = 0; S.bites = 0; S.log.length = 0; S.said.length = 0; S.on = true;
      }, { type, g, x, y, z, i });
      await p.keyboard.down('KeyW');
      const seen = await p.waitForFunction(() => S.s.state === 'stalk' || S.s.state === 'charge', { timeout: 6000, polling: 30 }).then(() => true, () => false); if (!seen) { await p.keyboard.up('KeyW'); continue; }
      told++; await wait(650); // (a person reads it first)
      const t0 = await p.evaluate(() => game.time); if (does !== 'swims on') await p.keyboard.down(does === 'down' ? 'KeyC' : 'Space');
      let l = null; for (let k = 0; k < 40; k++) { await wait(500); const q = await p.evaluate(() => [S.bites, S.s.state, game.time, game.player.pos.y, game.player.hidden]); if (k === 8) ys.push(q[3].toFixed(0) + (q[4] ? 'h' : '')); if (q[0]) break; if (l === null && (q[1] === 'patrol' || q[1] === 'retreat')) { l = q[2] - t0; lost.push(l); break; } }
      if (args.log && await p.evaluate(() => S.bites)) console.log('  ' + (await p.evaluate(() => S.log.map((q) => q.slice(1).join(',')))).join(' | '));
      bites += await p.evaluate(() => (S.on = false, S.bites > 0 ? 1 : 0)); for (const k of ['KeyC', 'Space', 'KeyW']) await p.keyboard.up(k);
    }
    const mid = lost.sort((a, c) => a - c)[lost.length >> 1];
    console.log(`${where}, she ${does}: seen ${told}, bitten ${bites}, shaken off ${lost.length}${mid ? ` after ${mid.toFixed(1)} s` : ''}  (depth ${ys.join(' ')})`);
  }
}
await b.close(); process.exit(0);
