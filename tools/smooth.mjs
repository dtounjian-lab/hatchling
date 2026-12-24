// Is the motion even? Records, from the live loop, how fast the camera, the turtle and a sibling move from one shown frame
// to the next (distance over the time between refreshes) and how much that speed shivers: the median and the worst twentieth
// of |change of speed| as a share of the speed. --load ms: a random busy wait each frame, so frame times vary.
import { launch, args } from './pace.mjs';
const base = args.base || 'http://localhost:4173', load = +(args.load || 0);
for (const ch of String(args.ch || '1,2,3,4,6').split(',')) {
  const b = await launch(), p = await b.newPage();
  await p.goto(`${base}/?ch=${ch}&nolock&mute&fresh&q=high`, { waitUntil: 'load' });
  await p.waitForFunction(() => window.game && game.state === 'play' && game.chapter && !game.frozen && (game.ui.fadeValue || 0) === 0, { timeout: 120000 });
  await p.evaluate(() => { game.player.invuln = 1e9; }); await p.keyboard.down('KeyW'); await new Promise((r) => setTimeout(r, 4000));
  const r = await p.evaluate(async (load) => {
    const G = game, P = G.player, rows = []; let on = true; const V = P.pos.constructor;
    const sib = G.crowd.agents.filter((a) => a.active).sort((a, b) => a.pos.distanceTo(P.pos) - b.pos.distanceTo(P.pos))[0];
    const r0 = G.post.render.bind(G.post);
    G.post.render = (d) => { r0(d); if (load) { const t = performance.now() + Math.random() * load; while (performance.now() < t); } };
    let last = -1;
    const f = (ts) => { if (on) requestAnimationFrame(f); if (G.time === last) return; last = G.time; const c = G.camera.position, n = P.pos.clone().project(G.camera); rows.push([ts, c.x, c.y, c.z, P.pos.x, P.pos.y, P.pos.z, n.x * 864, n.y * 500, sib ? sib.pos.x : 0, sib ? sib.pos.z : 0]); };
    requestAnimationFrame(f); await new Promise((r) => setTimeout(r, 9000)); on = false; return rows;
  }, load);
  const stat = (ix) => { const v = []; for (let i = 1; i < r.length; i++) { const dt = (r[i][0] - r[i - 1][0]) / 1000; v.push(ix.map((k) => (r[i][k] - r[i - 1][k]) / dt)); } const sp = v.map((a) => Math.hypot(...a)).sort((a, b) => a - b), m = sp[sp.length >> 1] || 1e-9; const j = []; for (let i = 1; i < v.length; i++) j.push(Math.hypot(...v[i].map((x, k) => x - v[i - 1][k])) / m); j.sort((a, b) => a - b); return `${(100 * j[j.length >> 1]).toFixed(1)}% / ${(100 * j[Math.floor(j.length * 0.95)]).toFixed(0)}%`; };
  const px = []; for (let i = 2; i < r.length; i++) px.push(Math.hypot(r[i][7] - 2 * r[i - 1][7] + r[i - 2][7], r[i][8] - 2 * r[i - 1][8] + r[i - 2][8])); px.sort((a, b) => a - b);
  console.log(`ch ${ch}: camera ${stat([1, 2, 3])}, turtle ${stat([4, 5, 6])}, sibling ${stat([9, 10])}, turtle on screen shivers ${px[px.length >> 1].toFixed(2)} px (worst twentieth ${px[Math.floor(px.length * 0.95)].toFixed(2)})`);
  await b.close();
}
