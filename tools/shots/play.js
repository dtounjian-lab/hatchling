let r;
for (let i = 0; i < 12; i++) { r = await bench.play(game, 30000); if (r.stage >= r.of || r.state === 'results') break; }
return r;
