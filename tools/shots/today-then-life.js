// An outing, back to the beach, and then a whole life in the same page: the life must run as it does from a fresh load.
//   node tools/shot.mjs --url "/?today=2026-12-24&q=low" --run tools/shots/today-then-life.js
const G = game, T = G.today;
const real = async (fn, ms = 8000) => { const t0 = performance.now(); while (performance.now() - t0 < ms && !fn()) await H.sleep(50); return !!fn(); };
await real(() => G.state === 'title', 20000); await H.sleep(4500);
T.goBtn.click();
await real(() => G.state === 'play' && G.chapterIndex === 8 && T.missions.length === 3, 120000);
for (let i = 0; i < 100; i++) { G.step(0.05); await H.sleep(4); }
// eat something and ring nothing: then home
const before = { eaten: G.stats.eaten, playTime: G.stats.playTime };
G.pause(); await H.sleep(200); T.beachBtn.click();
await real(() => G.state === 'title' && !T.leaving, 10000);
await H.sleep(1200);
const title = { state: G.state, ch: G.chapterIndex, lives: localStorage.getItem('hatchling.lives'), stats: { eaten: G.stats.eaten, playTime: +G.stats.playTime.toFixed(1) }, hunt: G.hunt.state, crowd: G.crowd.activeCount };
document.getElementById('beginBtn').click();
await real(() => G.state === 'play' && G.chapterIndex === 0, 10000);
let r;
for (let i = 0; i < 14; i++) { r = await bench.play(G, 30000); if (r.stage >= r.of || r.state === 'results') break; }
return { before, title, life: { stage: r.stage, of: r.of, state: r.state, log: r.log }, errs: (window.__errs || []).slice(0, 8) };
