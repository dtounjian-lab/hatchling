// What each chapter looks like in play, from the real loop: node tools/look.mjs --base <url> --out .shots/look --ch 1,2 --at 4,20
import { launch } from './pace.mjs';
import fs from 'node:fs';
const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') ? [...a, [v.slice(2), arr[i + 1]]] : a), []));
const out = args.out || '.shots/look', base = args.base || 'http://localhost:4173'; fs.mkdirSync(out, { recursive: true });
await Promise.all(String(args.ch || '1,2,3,4,6,7').split(',').map(async (ch, k) => {
  await new Promise((r) => setTimeout(r, k * 300));
  const b = await launch(), p = await b.newPage();
  await p.goto(`${base}/?ch=${ch}&nolock&mute&fresh&q=high${args.extra || ''}`, { waitUntil: 'load' });
  await p.waitForFunction(() => window.game && game.state === 'play' && game.chapter && !game.frozen && (game.ui.fadeValue || 0) === 0, { timeout: 120000 });
  await p.keyboard.down('KeyW'); let t = 0;
  for (const at of String(args.at || '5,18').split(',').map(Number)) { await new Promise((r) => setTimeout(r, (at - t) * 1000)); t = at; await p.screenshot({ path: `${out}/ch${ch}-${at}s.jpg`, type: 'jpeg', quality: 85 }); }
  await b.close();
}));
process.exit(0);
