// The small pictures of the finds and the hats for the page: taken with the field guide's own studio.
//   npx vite build && (a server on 8787) && node tools/turn.mjs node tools/find-icons.mjs http://localhost:8787
// writes public/assets/find/<id>.webp (needs python3 with Pillow for the last step). A third argument takes only the ids it matches: ... http://localhost:8787 ^tooth_
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const base = process.argv[2] || 'http://localhost:8787', out = 'public/assets/find', tmp = '.shots/find'; fs.mkdirSync(out, { recursive: true }); fs.mkdirSync(tmp, { recursive: true });
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--window-size=640,400'], defaultViewport: { width: 640, height: 400 }, protocolTimeout: 600000 });
try {
  const p = await b.newPage(); p.on('pageerror', (e) => console.log('ERR', String(e))); p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warn') console.log(m.type(), m.text().slice(0, 300)); });
  await p.goto(`${base}/?sea&nolock&mute&q=${/tooth/.test(process.argv[3] || '') ? 'high' : 'low'}`); // (the teeth alone are taken with their fine detail, which Low leaves out) await p.waitForFunction(() => window.game && game.seaLoaded && game.album && game.treasures && game.treasures.shape.gnome, { timeout: 90000 });
  await p.evaluate(() => { game.album.open(); }); await p.waitForFunction(() => game.album.studio, { timeout: 20000 });
  const pics = await p.evaluate((pat) => {
    const only = pat ? new RegExp(pat) : null, S = game.album.studio, r = {}, flat = { sand_dollar: 'flat', sea_star: 'flat', flipflop: 'three' };
    const copy = (g) => { const c = g.clone(); c.visible = true; c.traverse((o) => { if (o.isMesh) { const m = o.material.clone ? new o.material.constructor() : o.material; m.copy(o.material); m.onBeforeCompile = () => {}; m.customProgramCacheKey = () => 'icon'; if (o.geometry.attributes.aLook) { const L = o.geometry.attributes.aLook; m.roughness = L.getX(0); m.metalness = Math.min(0.55, L.getY(0)); if (L.getZ(0) > 0.3) { m.transparent = false; m.emissive.setHex(0xffffff); m.emissiveIntensity = 0; m.roughness = 0.35; } } o.material = m; } }); return c; };
    const own = (g) => { const c = g.clone(); c.visible = true; return c; }; // (a tooth keeps its own material: enamel and root are drawn in it)
    for (const t of game.treasures.list) if (!only || only.test(t.id)) r[t.id] = S.shoot((t.kind === 'tooth' ? own : copy)(game.treasures.make(t.id)), { view: t.kind === 'tooth' ? 'flat' : flat[t.id] || 'three', w: 256, h: 256, yaw: t.kind === 'silly' || t.kind === 'ship' ? 0.3 : 0 });
    if (!only) for (const h of game.hats.list) r['hat_' + h.id] = S.shoot(copy(game.hats.make(h.id)), { view: 'low', w: 256, h: 256, yaw: 0.3 });
    return r;
  }, process.argv[3] || '');
  for (const k in pics) { if (!pics[k]) { console.log('no picture', k); continue; } fs.writeFileSync(`${tmp}/${k}.png`, Buffer.from(pics[k].split(',')[1], 'base64')); execFileSync('python3', ['-c', `from PIL import Image; i = Image.open('${tmp}/${k}.png').convert('RGBA'); i = i.crop(i.getbbox()); n = max(i.size); o = Image.new('RGBA', (n + 8, n + 8)); o.paste(i, ((n + 8 - i.width) // 2, (n + 8 - i.height) // 2)); o.resize((128, 128), Image.LANCZOS).save('${out}/${k}.webp', quality=86, method=6)`]); }
  console.log(Object.keys(pics).length, 'pictures');
} finally { await b.close(); }
