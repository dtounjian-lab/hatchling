// A first look at today's outing (load with /?ch=8&today=YYYY-MM-DD): the HUD, the start, where things are.
const G = game, P = G.player, T = G.today;
const run = async (sec) => { for (let i = 0; i < sec * 20; i++) { G.step(0.05); await H.sleep(4); } };
await run(5);
await H.sleep(4200);
await run(1);
await H.page('hud-start');
const info = {
  state: G.state, ch: G.chapterIndex, day: T.outingDay, missions: T.missions.map((m) => [m.id, m.done, m.readout().replace(/<[^>]+>/g, ''), m.line()]),
  pos: P.pos.toArray().map((v) => +v.toFixed(1)), growth: P.growth, followers: G.followers.list.map((f) => [f.name, f.a.active, f.a.pos.toArray().map((v) => +v.toFixed(1))]),
  garden: G.garden.built ? G.garden.site.toArray().map((v) => +v.toFixed(1)) : null, lives: localStorage.getItem('hatchling.lives'),
  targets: T.missions.map((m) => { const t = m.target(P); return t ? [t.label, t.pos.toArray().map((v) => Math.round(v))] : null; }),
};
return { info, errs: window.__errs };
