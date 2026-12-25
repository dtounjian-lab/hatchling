// A bottle for you, in real Chrome windows: hidden in one, found in the other, as two people would who are hardly ever there
// at the same time.
//   npx vite build && (npx wrangler dev -c wrangler.next.jsonc --port 8791 --inspector-port 8891 &)
//   node tools/bottle-test.mjs http://localhost:8791            the whole story, checked (add a part of a check's group: panel, pair, sea, put)
//   node tools/bottle-test.mjs <base> runs 9                    the crude player looks for so many bottles: how long it takes
//   node tools/bottle-test.mjs <base> look                      large pictures of every moment, to look at (.shots/play-bottle)
//   node tools/bottle-test.mjs <base> same                      twelve pictures at the lowest and at the highest quality, to compare
//   node tools/bottle-test.mjs <base> places                    takes the ten old photographs of the sea's own bottles again (src/play)
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const base = process.argv[2] || 'http://localhost:8791', part = process.argv[3] || 'all', out = '.shots/play-bottle'; fs.mkdirSync(out, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0; const check = (name, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info !== '' ? '  (' + info + ')' : ''}`); };
const open_ = []; process.on('exit', () => { for (const b of open_) { try { b.process().kill(); } catch (e) { /* closed already */ } } });
const launch = async (w = 640, h = 400) => { const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', `--window-size=${w},${h}`, '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: w, height: h, deviceScaleFactor: 1 }, protocolTimeout: 900000 }); open_.push(b); return b; };
// a page that no longer answers says where it is stuck, and the test stops there
const dog = async (p) => {
  const c = await p.createCDPSession(); await c.send('Debugger.enable'); c.on('Debugger.paused', (m) => { console.log('STUCK in ' + m.callFrames.slice(0, 9).map((f) => `${f.functionName || '?'} ${f.url.split('/').pop()}:${f.location.lineNumber}:${f.location.columnNumber}`).join(' < ')); process.exit(1); });
  let from = Date.now(), out = false; const t = setInterval(async () => { if (out) { if (Date.now() - from > 45000) { clearInterval(t); c.send('Debugger.pause').catch(() => {}); } return; } out = true; from = Date.now(); try { await c.send('Runtime.evaluate', { expression: '1' }); out = false; } catch (e) { clearInterval(t); } }, 2000);
};
const open = async (br, url) => { const p = await br.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 260))); p.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errs.push(m.text().slice(0, 260)); }); await p.goto(base + url, { waitUntil: 'load' }); dog(p); return { p, errs, br }; };
const ev = (q, f, ...a) => q.p.evaluate(f, ...a);
const until = (q, f, ms = 60000, ...a) => q.p.waitForFunction(f, { timeout: ms }, ...a).then(() => true, () => false);
const phase = (q, ph, ms = 90000) => until(q, (x) => window.game && game.play && game.play.phase === x, ms, ph);
const shot = (q, n) => q.p.screenshot({ path: `${out}/${n}.jpg`, type: 'jpeg', quality: 86 });
const key = async (q, ...ks) => { for (const k of ks) { await q.p.keyboard.press(k); await wait(90); } };
const robot = (q, skill) => ev(q, (s) => { if (s != null) window.__skill = s; if (window.__r) return; let was = performance.now(); window.__r = setInterval(() => { const now = performance.now(), L = game.play; if (L.cur && L.cur.robot && L.phase === 'run') L.cur.robot((now - was) / 1000); was = now; }, 33); }, skill);
const noRobot = (q) => ev(q, () => { clearInterval(window.__r); window.__r = 0; if (game.play.cur && game.play.cur.robotKeys) game.play.cur.robotKeys(false); });
const st = (q) => ev(q, () => { const L = game.play, c = L.cur; return { phase: L.phase, st: c && c.st, ph: c && c.ph, mode: c && c.mode, sec: c && c.sec, holes: c && c.holes, over: c && c.passed, card: L.cardUp ? L.endCard.querySelector('.pe-text').innerText.replace(/\s*\n\s*/g, ' / ') : '', errs: window.__errs || [] }; });
const titled = async (q, name) => { await until(q, () => window.game && game.state === 'title', 120000); await ev(q, (n) => { const e = document.getElementById('turtleName'); e.value = n; e.dispatchEvent(new Event('input')); game.coop.rename(); }, name); };
// stand her beside the spot, as if she had swum there
const beside = (q, d = 1.5) => ev(q, (d) => { const c = game.play.cur, P = game.player, s = c.spot; P.placeAt(P.pos.clone().set(s.x, s.y + 1.5, s.z - (P.size * 0.62 + 0.45) - d), 0, 'swim'); game.rig.snap(P); }, d);

// ---------------------------------------------------------------- the old photographs
if (part === 'places') {
  const br = await launch(960, 600), q = await open(br, '/?ch=8&nolock&mute&q=high&soon&today=2026-12-24'); await until(q, () => window.game && game.state === 'play' && game.chapter && !game.frozen && game.ui.fadeValue === 0 && game.play.worlds.bottle, 180000);
  const P = await import('data:text/javascript,' + encodeURIComponent(fs.readFileSync('src/play/bottle-places.js', 'utf8').replace(/const PICS[\s\S]*$/, '')));
  for (const S of P.SEA_PLACES) {
    const url = await ev(q, async (S) => {
      const R = game.rig, T = game.player, [a, b, c, x, y, z] = S.cam, v = (x, y, z) => T.pos.clone().set(x, y, z), o = { pos: v(a, b, c), look: v(x, y, z), fov: 45, follow: 30, lambda: 60 }; T.visible = false; T.control = false; for (const k of ['jellies']) { const J = game[k], n = J && (J.group || J.root); if (n) n.visible = false; }
      T.placeAt(v(S.at[0], Math.min(-1.5, b + 4), S.at[1]), 0, 'swim'); R.override = o;
      for (let i = 0; i < 16; i++) { R.blend = 1; R.pos.copy(o.pos); R.look.copy(o.look); R.fov = 45; game.atmos.grade.cut = 2; game.step(0.1, 1 / 20); T.vel.set(0, 0, 0); }
      game.post.render(1 / 60);
      const C = document.createElement('canvas'); C.width = 480; C.height = 300; const g = C.getContext('2d'); g.drawImage(game.renderer.domElement, 0, 0, 480, 300);
      // an old print: brown, faded, darker at its corners, a little dirt and a crease
      const D = g.getImageData(0, 0, 480, 300), d = D.data, L = new Float32Array(480 * 300); let s = [];
      for (let i = 0; i < L.length; i++) { L[i] = d[i * 4] * 0.42 + d[i * 4 + 1] * 0.4 + d[i * 4 + 2] * 0.18; if (i % 7 === 0) s.push(L[i]); } s.sort((p, q) => p - q); const lo = s[Math.floor(s.length * 0.015)], hi = s[Math.floor(s.length * 0.985)];
      let r = 11; for (const c of S.id) r = (r * 31 + c.charCodeAt(0)) % 2147483647; const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647), fold = 90 + rnd() * 300;
      for (let i = 0; i < L.length; i++) { const px = i % 480, py = (i / 480) | 0, u = px / 480 - 0.5, w = py / 300 - 0.5; let k = Math.min(1, Math.max(0, (L[i] - lo) / (hi - lo))); k = k * k * (3 - 2 * k) * 0.35 + k * 0.65; k *= 1 - 0.62 * Math.pow(u * u + w * w, 0.9) * 1.7; k += (rnd() - 0.5) * 0.045; if (Math.abs(px - fold - Math.sin(py * 0.05 + fold) * 3) < 0.8) k += 0.1; k = Math.max(0, Math.min(1, k)); d[i * 4] = 38 + 202 * k; d[i * 4 + 1] = 25 + 188 * k; d[i * 4 + 2] = 14 + 150 * k; }
      g.putImageData(D, 0, 0); g.fillStyle = 'rgba(240,226,190,0.55)'; for (let i = 0; i < 26; i++) { g.beginPath(); g.arc(rnd() * 480, rnd() * 300, rnd() * 1.3, 0, 7); g.fill(); }
      return C.toDataURL('image/jpeg', 0.74);
    }, S);
    fs.writeFileSync(`src/play/bottle-sea-${S.id}.jpg`, Buffer.from(url.split(',')[1], 'base64')); console.log(S.id, Math.round(url.length * 0.75 / 1024) + ' KB', S.line.length + ' letters');
  }
  await br.close(); process.exit(0);
}

const room = 'bott' + Math.random().toString(36).slice(2, 8), W = part === 'look' ? 1440 : 640, H = part === 'look' ? 900 : 400, Q = part === 'look' ? 'high' : 'low';
const player = async (name, q = Q, extra = '') => { const b = await launch(W, H), a = await open(b, `/?nolock&mute&soon&q=${q}&room=${room}${extra}`); await titled(a, name); await until(a, () => game.net.status === 'open' && game.home.ready && game.play.worlds.bottle, 180000); await wait(1700); return a; };
const put = { gift: 0, ink: 1, hat: 2, ducks: 3, burp: 4, nest: 5 };
// written on the keyboard alone, from the title screen or from the sea
const write = async (q, line, what, how = 'title') => {
  if (how === 'title') await q.p.click('.sea-row [data-id="bottle"]'); else { await key(q, 'KeyT'); await wait(400); const n = await ev(q, () => document.querySelector('.pp-t[data-id="bottle"] kbd').textContent); await key(q, /\d/.test(n) ? `Digit${n}` : `Key${n}`); }
  await wait(400); const at = await ev(q, () => game.bottlePanel.list.findIndex((c) => c.id === 'write')); if (at < 0) return false;
  for (let i = 0; i < at; i++) await key(q, 'ArrowRight'); await key(q, 'Enter'); await wait(200); await q.p.keyboard.type(line, { delay: 4 }); await key(q, 'Enter');
  for (let i = 0; i < put[what]; i++) await key(q, 'ArrowRight'); await wait(200); return true;
};
const hidden = async (q, stay = true) => { await phase(q, 'run', 180000); await robot(q); const ok = await phase(q, 'end', 200000); await until(q, () => game.play.cardUp, 9000); await noRobot(q); return ok; };

if (part === 'look') {
  const only = process.argv[4] ? process.argv[4].split(',') : null, want = (k) => !only || only.includes(k);
  const a = await player('Devon'); if (want('title')) await shot(a, 'l-title-empty');
  if (want('panel')) { await a.p.click('.sea-row [data-id="bottle"]'); await wait(700); await shot(a, 'l-panel-home'); await key(a, 'Escape'); }
  await write(a, 'I moved a rock so it looks nicer. You are welcome', 'hat'); if (want('panel')) { await wait(300); await shot(a, 'l-panel-write'); }
  await key(a, 'Enter'); await phase(a, 'count', 180000); await wait(1500); await shot(a, 'l-hide-intro'); await robot(a);
  await until(a, () => game.play.phase === 'run' && game.play.cur.st === 'carry' && game.play.cur.okay, 60000); await wait(400); await shot(a, 'l-hide-carry');
  await until(a, () => game.play.cur.st === 'carry' && game.play.cur.okay && game.play.cur.okay.ok && game.play.cur.near(game.player), 60000); await shot(a, 'l-hide-good');
  await until(a, () => game.play.cur.st === 'tuck', 60000); await noRobot(a); await wait(500); await shot(a, 'l-hide-tuck1'); await wait(600); await shot(a, 'l-hide-tuck2'); await wait(1300); await shot(a, 'l-hide-tuck3');
  await until(a, () => game.play.cur.st === 'photo', 20000); await wait(900); await shot(a, 'l-hide-photo'); await key(a, 'KeyQ'); await wait(700); await shot(a, 'l-hide-photo2'); await key(a, 'KeyE');
  await until(a, () => game.play.cur.st === 'bet', 20000); await wait(1300); await shot(a, 'l-hide-bet'); await key(a, 'Digit2'); await until(a, () => game.play.cardUp, 20000); await wait(700); await shot(a, 'l-hide-card'); await key(a, 'KeyC'); await wait(400); await shot(a, 'l-hide-copied');
  if (want('toast')) { await key(a, 'Enter'); await wait(800); }
  const b = await player('Christine'); await shot(b, 'l-title-waiting'); await b.p.click('.sea-row [data-id="bottle"]'); await wait(900); await shot(b, 'l-panel-waiting'); await key(b, 'Escape');
  for (const k of only ? only.filter((x) => x in put) : Object.keys(put)) {
    // (each kind of thing in the same bottle, one after the other)
    await ev(b, (k) => { const H = game.home, n = H.keys('bottle.b.devon')[0], r = H.get(n) || window.__b; window.__b = r; window.__p ? H.set('pic.bottle.devon', window.__p) : H.fetch('pic.bottle.devon', (v) => { window.__p = v; }); H.set('bottle.b.devon', { ...r, id: 'look' + k + Date.now().toString(36), put: k, item: k === 'hat' ? 'party' : k === 'gift' ? 'junonia' : null }); }, k); await wait(300);
    if (k === (only || ['gift'])[0] || (await ev(b, () => game.state)) === 'title') await b.p.click('.bottle-strip'); else await ev(b, () => game.play.propose('bottle', { m: 'find', k: 'bottle.b.devon' }));
    await wait(500); await phase(b, 'count', 180000); await wait(1200); if (k === 'gift') await shot(b, 'l-find-intro'); await phase(b, 'run', 20000); await wait(1200); if (k === 'gift') { await shot(b, 'l-find-start'); await b.p.keyboard.down('KeyQ'); await wait(600); await shot(b, 'l-find-big'); await b.p.keyboard.up('KeyQ'); }
    await beside(b, 7); await wait(1300); if (k === 'gift') await shot(b, 'l-find-near'); await beside(b, 0.3); await wait(700); if (k === 'gift') await shot(b, 'l-find-hot');
    if (k === 'gift') { await ev(b, () => { game.play.cur.t0 = 181; }); await wait(3500); await beside(b, 9); await wait(500); await shot(b, 'l-find-bubbles'); await beside(b, 5); await key(b, 'KeyE'); await wait(400); await shot(b, 'l-find-dig'); await wait(1200); await shot(b, 'l-find-hole'); await beside(b, 0.3); await wait(500); }
    await key(b, 'KeyE'); await until(b, () => game.play.cur.st === 'open', 9000);
    if (k === 'gift' || k === 'nest') { await wait(600); await shot(b, `l-open-${k}-rise`); await until(b, () => game.play.cur.ph === 'cork', 9000); await wait(700); await shot(b, `l-open-${k}-cork`); }
    if (k === 'nest') { await until(b, () => game.play.cur.nest === 1 && game.play.cur.ph === 'cork', 9000); await wait(300); await shot(b, 'l-open-nest-2'); await until(b, () => game.play.cur.nest === 2 && game.play.cur.ph === 'cork', 9000); await wait(300); await shot(b, 'l-open-nest-3'); }
    await until(b, () => game.play.cur.ph === 'paper', 12000); await wait(150); if (k === 'gift') await shot(b, 'l-open-pop'); await until(b, () => game.play.cur.ph === 'read', 12000); await wait(k === 'nest' ? 700 : 1500); await shot(b, `l-read-${k}`); await until(b, () => game.play.cur.done > 0.9, 15000); if (k === 'gift' || k === 'nest') await shot(b, `l-read-${k}-done`);
    await key(b, 'KeyE'); for (const [i, ms] of ({ gift: [900, 1100], ink: [1050, 1500], hat: [1300, 700, 1300], ducks: [1800, 1300, 2200], burp: [1100, 700, 700, 900], nest: [200] }[k]).entries()) { await wait(ms); await shot(b, `l-put-${k}-${i}`); }
    await until(b, () => game.play.cardUp, 20000); await wait(900); await shot(b, `l-card-${k}`); console.log(k, JSON.stringify(await st(b)));
  }
  console.log('errors:', [...a.errs, ...b.errs].join(' | ') || 'none'); process.exit(0);
}

if (part === 'same') {
  // the same twelve pictures at the lowest and the highest quality, one above the other, to compare by eye
  for (const ql of ['low', 'high']) {
    const b = await launch(960, 600), q = await open(b, `/?ch=8&nolock&mute&q=${ql}&soon&today=2026-12-24`); await until(q, () => window.game && game.state === 'play' && !game.frozen && game.ui.fadeValue === 0 && game.play.worlds.bottle, 180000);
    for (let i = 0; i < 12; i++) {
      const m = await ev(q, (i) => {
        const sea = game.play.worlds.bottle.sea, R = game.rig, T = game.player; let r = 77 + i * 9973; const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647), v = T.pos.clone(); rnd(); rnd(); let c = null, k = 0;
        do { const m = sea.marks[Math.floor(rnd() * sea.marks.length)], a = rnd() * 6.283, d = m.r + 1.5 + rnd() * 9; v.set(m.x + Math.sin(a) * d, 0, m.z + Math.cos(a) * d); v.y = sea.sand(v.x, v.z); c = sea.check(v); } while (!c.ok && k++ < 900);
        const s = sea.shots(v, { ...c.mark }, 0)[0], o = { pos: s.pos, look: s.look, fov: s.fov, follow: 30, lambda: 60 }; T.visible = false; T.control = false; T.placeAt(v.clone().setY(Math.min(-1.5, s.pos.y + 3)), 0, 'swim'); R.override = o;
        for (let j = 0; j < 14; j++) { R.blend = 1; R.pos.copy(o.pos); R.look.copy(o.look); R.fov = o.fov; game.atmos.grade.cut = 2; game.step(0.1, 1 / 20); T.vel.set(0, 0, 0); }
        game.post.render(1 / 60); const C = document.createElement('canvas'); C.width = 480; C.height = 300; C.getContext('2d').drawImage(game.renderer.domElement, 0, 0, 480, 300);
        return [`${c.mark.name} ${v.x.toFixed(1)},${v.z.toFixed(1)}`, C.toDataURL('image/jpeg', 0.85).split(',')[1]];
      }, i);
      fs.writeFileSync(`${out}/same-${String(i).padStart(2, '0')}-${ql}.jpg`, Buffer.from(m[1], 'base64')); console.log(ql, i, m[0]);
    }
    await b.close();
  }
  process.exit(0);
}

const text = (q, s) => ev(q, (s) => { const e = document.querySelector(s); return e && e.checkVisibility() ? e.innerText.replace(/\u200b/g, '').replace(/\s+/g, ' ').trim() : ''; }, s);
const panel = (q) => ev(q, () => { const B = game.bottlePanel; return B && B.on ? { view: B.view, ids: B.list.map((c) => c.id || c), text: B.box.innerText.replace(/\s+/g, ' '), news: (B.box.querySelector('.bk-news') || {}).innerText || '' } : null; });
const ask = async (q) => { await q.p.click('.sea-row [data-id="bottle"]'); await wait(500); return panel(q); };
const over = async (q) => { await ev(q, () => game.play.quit()); await wait(700); };
// everything of the letter, to the card
const openIt = async (q) => { await beside(q, 0.3); await wait(500); await key(q, 'KeyE'); if (!await until(q, () => game.play.cur.st === 'open', 9000)) return null; await until(q, () => game.play.cur.ph === 'read', 20000); await wait(700); await key(q, 'KeyE'); await wait(500); const line = await text(q, '.bp-l'), raw = await ev(q, () => document.querySelector('.bp-l').querySelectorAll('b,img,script').length); await key(q, 'KeyE'); await phase(q, 'end', 30000); await until(q, () => game.play.cardUp, 12000); await wait(500); return { line, raw }; };
const clean = (q) => ev(q, () => { const G = game, c = G.play.made.bottle; return G.play.phase === 'off' && !document.body.classList.contains('playing') && G.player.visible && G.player.control !== false && !G.player.digging && !G.rig.override && !c.things.some((b) => b.group.visible) && !c.work.heap.visible && !c.work.holes.visible && !document.querySelector('.bottle-clue.show, .bottle-finder.show, .bottle-bet.show, .bottle-paper.show, .bottle-got.show'); });

if (part === 'all' || part === 'sea') {
  const b = await launch(), q = await open(b, '/?nolock&mute&soon&q=low&today=2026-12-24'); await until(q, () => window.game && game.state === 'title' && game.play.worlds.bottle, 180000); await wait(1600);
  let P = await ask(q); check('alone: the panel offers the sea\'s own, and nothing that needs two', P && P.ids.join() === 'sea', P && P.ids.join());
  await key(q, 'Escape'); check('Esc closes it', !(await panel(q))); await ask(q); await key(q, 'Enter');
  check('one press, and into the water', await phase(q, 'run', 150000));
  const w = await ev(q, async () => { const { sea, spot } = game.play.cur, P = game.player, out = []; return { far: Math.hypot(P.pos.x - spot.x, P.pos.z - spot.z), pic: !!game.play.cur.pic, clue: document.querySelector('.bottle-clue').classList.contains('show') }; });
  check('it starts about 120 away, with the picture in the corner', Math.abs(w.far - 120) < 30 && w.pic && w.clue, `${Math.round(w.far)} away`);
  const O = await openIt(q); let s = await st(q); check('found, opened and read', !!O && O.line.length > 20 && /Found in/.test(s.card), s.card);
  await over(q); check('nothing of it is left behind', await clean(q));
  // all ten, one after the other: each can be stood beside, is in no rock, and starts in open water
  for (let i = 0; i < 10; i++) {
    await ev(q, (i) => game.play.propose('bottle', { m: 'sea', i }), i); await phase(q, 'run', 40000);
    const t = await ev(q, () => { const c = game.play.cur, s = c.sea, p = c.spot, P = game.player; return { id: c.place.id, ok: s.check(p).ok, rock: +(s.rock(p.x, p.z) - p.y).toFixed(2), start: +(P.pos.y - Math.max(s.sand(P.pos.x, P.pos.z), s.rock(P.pos.x, P.pos.z))).toFixed(1), far: Math.round(Math.hypot(P.pos.x - p.x, P.pos.z - p.z)) }; });
    await beside(q, 0.3); await wait(400); await key(q, 'KeyE'); const got = await until(q, () => game.play.cur.st === 'open', 6000); await over(q);
    check(`the sea's own at "${t.id}" can be found`, t.ok && t.rock < 0.05 && t.start > 0.5 && got, JSON.stringify(t));
  }
  // all of it at once, which never happens: within the budget of one game
  const cost = await ev(q, () => { const c = game.play.made.bottle; let calls = 0, tris = 0; const add = (o) => o.traverse((m) => { if (!m.isMesh && !m.isPoints && !m.isSprite) return; calls++; const g = m.geometry; tris += (((g.index || g.attributes.position).count / 3) | 0) * (m.isInstancedMesh ? m.instanceMatrix.count : 1); }); for (const T of [...c.things, c.work, c.ring, c.glint, c.bubble, c.ducks]) for (const k in T) if (T[k] && T[k].isObject3D && T[k].parent === game.scene) add(T[k]); return { calls, tris }; });
  check('its own things: under 40 draw calls and 120k triangles', cost.calls < 40 && cost.calls > 4 && cost.tris < 120000, `${cost.calls}, ${Math.round(cost.tris / 1000)}k`);
  check('alone: no errors', !q.errs.length, q.errs.join(' | ')); await b.close();
}
if (part === 'all' || part === 'pair') {
  const line = '<b>You & me</b> "under" the arch, it\'s here', a = await player('Devon'); let P;
  await ev(a, () => game.treasures.give('junonia', { quiet: true })); await wait(500);
  check('written on the keyboard alone', await write(a, line + 'x'.repeat(90), 'gift')); P = await ev(a, () => ({ n: game.bottlePanel.line.length, el: document.querySelector('.bottle-line').tagName })); check('eighty letters at most, in an input', P.n === 80 && P.el === 'INPUT', P.n);
  await key(a, 'Escape', 'Escape'); await write(a, line, 'gift'); const chest = await ev(a, () => { const C = game.bottlePanel.chest(); while (C[game.bottlePanel.gift % C.length].id !== 'junonia') game.bottlePanel.step(1); return game.treasures.count('junonia'); }); await key(a, 'Enter');
  check('hidden: carried, tucked in, photographed, bet on', await hidden(a)); await wait(1500);
  let r = await ev(a, () => { const H = game.home, b = H.get('bottle.b.devon'); return new Promise((res) => H.fetch('pic.bottle.devon', async (p) => { const i = new Image(); i.src = p || ''; await i.decode().catch(() => {}); res({ b, rec: JSON.stringify(b).length, pic: (p || '').length, w: i.width, h: i.height, chest: game.treasures.count('junonia') }); })); });
  check('its picture: 480 x 300, under 38 KB; its record under 2000 letters', r.w === 480 && r.h === 300 && r.pic > 4000 && r.pic < 38 * 1024 && r.rec < 2000, `${Math.round(r.pic / 1024)} KB, ${r.rec} letters`);
  check('the gift left the chest', r.b.item === 'junonia' && r.chest === chest - 1, `${chest} to ${r.chest}`);
  await key(a, 'KeyC'); await wait(400); r = await ev(a, () => game.bottlePost.lastCopy || ''); check('a line to send, with the link', /Something is waiting/.test(r) && r.includes(room), r.replace('\n', ' '));
  await over(a); check('nothing of it is left behind (hiding)', await clean(a));
  await key(a, 'KeyT'); await wait(300); const n = await ev(a, () => document.querySelector('.pp-t[data-id="bottle"] kbd').textContent); await key(a, /\d/.test(n) ? `Digit${n}` : `Key${n}`); await wait(400); P = await panel(a);
  check('from the sea too: her own is never offered to her, and there is no second one', P && P.ids.join() === 'mine,sea', P && P.ids.join()); await key(a, 'Escape'); await a.br.close();

  // hours later. The one who hid it is gone
  const b = await player('Christine'); check('waiting on the title', /A bottle from Devon/.test(await text(b, '.bottle-strip')), await text(b, '.bottle-strip')); check('and on its tile', await ev(b, () => document.querySelector('.sea-row [data-id="bottle"]').dataset.badge === 'From Devon'));
  P = await ask(b); check('the panel offers it first', P.ids.join() === 'find,write,sea', P.ids.join()); await key(b, 'Enter'); await phase(b, 'run', 150000); await until(b, () => !!game.play.cur.pic, 9000);
  r = await ev(b, () => { const P = game.player, c = game.play.cur; return { far: Math.hypot(P.pos.x - c.spot.x, P.pos.z - c.spot.z), up: P.pos.y - c.sea.sand(P.pos.x, P.pos.z), pic: !!c.pic }; }); check('in the water, with the picture', r.pic && r.far > 60 && r.up > 0.5, `${Math.round(r.far)} away`);
  // warmth, by word as well as by color
  const W = []; for (const d of [80, 40, 20, 6]) { await beside(b, d); await wait(350); W.push(await text(b, '.bc-w b')); } check('cold, warm, warmer, hot: in words', W.join() === 'Cold,Warm,Warmer,Hot', W.join());
  await beside(b, 25); await key(b, 'KeyE'); await wait(300); check('digging needs the sand, and a wrong hole is only a hole', await ev(b, () => game.play.cur.st !== 'open'));
  await wait(2500); const t1 = (await st(b)).sec; await over(b); check('nothing of it is left behind (looking)', await clean(b)); check('left in the middle: it is still there', await ev(b, () => !!game.home.get('bottle.b.devon')));
  await ev(b, () => game.play.propose('bottle', { m: 'find', k: 'bottle.b.devon' })); await phase(b, 'run', 40000); const t2 = (await st(b)).sec; check('and the clock goes on where it stopped', t1 > 2 && t2 >= Math.floor(t1), `${t1.toFixed(1)} then ${t2.toFixed(1)}`);
  await ev(b, () => { game.play.cur.t0 = 125; }); const O = await openIt(b); check('the line, letter for letter, and as letters only', !!O && O.line.replace(/\s+/g, ' ') === line && O.raw === 0, O && O.line);
  await wait(1200); r = await ev(b, () => ({ card: game.play.endCard.querySelector('.pe-text').innerText.replace(/\s+/g, ' '), gift: game.treasures.count('junonia'), b: game.home.get('bottle.b.devon'), res: game.home.get('bottle.r.devon'), pt: [+game.home.get('bottle.pt.devon') || 0, +game.home.get('bottle.pt.christine') || 0] }));
  check('found: its time, the gift, a point to one of them', /Found in 2:/.test(r.card) && /Junonia/.test(r.card) && r.gift === chest && !r.b && r.pt[0] + r.pt[1] === 1 && r.pt[r.res.right ? 0 : 1] === 1, `${JSON.stringify(r.res)} ${r.pt}`);
  // B on the card: one back, straight away
  await key(b, 'KeyB'); await wait(400); P = await panel(b); check('B: write one back', !!P && P.ids.includes('write'), P && P.ids.join()); await key(b, 'Escape'); await over(b); await b.br.close();

  // and the next morning
  const c = await player('Devon'); const strip = await text(c, '.bottle-strip'); check('the hider hears how it went', /Christine found yours in 2:/.test(strip), strip); P = await ask(c); check('and reads it in the panel, with the tally', /Christine found yours/.test(P.news) && /Between you two/.test(P.text), P.news.replace(/\n/g, ' '));
  await key(c, 'Escape'); await wait(1800); const again = [await text(c, '.bottle-strip'), (await ask(c)).news]; check('once', !again[0] && !again[1], again.join(' / ')); await key(c, 'Escape');
  // called back
  await write(c, 'Never mind this one', 'gift'); const had = await ev(c, () => { const C = game.bottlePanel.chest(); return [C[0].id, C[0].n]; }); await key(c, 'Enter'); await hidden(c); await over(c); await ev(c, () => game.bottlePanel.open((x) => game.play.propose('bottle', x))); await wait(300); await key(c, 'Enter'); await wait(300); P = await panel(c); await key(c, 'ArrowRight', 'Enter'); await wait(1500);
  r = await ev(c, (id) => ({ b: game.home.get('bottle.b.devon'), n: game.treasures.count(id) }), had[0]); check('called back: gone from the sea, the gift in the chest again', P.view === 'mine' && !r.b && r.n === had[1], `${had} to ${r.n}`); await key(c, 'Escape');
  check('the two of them: no errors', !a.errs.length && !b.errs.length && !c.errs.length, [...a.errs, ...b.errs, ...c.errs].join(' | ')); await c.br.close();
}
if (part === 'all' || part === 'put') {
  // everything that can be in it, to the card; and a hat that stays
  const b = await player('Christine'); await ev(b, () => game.play.fromTitle('bottle', { m: 'sea', i: 0 })); await phase(b, 'run', 150000); await over(b);
  for (const [k, item] of [['ink', null], ['hat', 'party'], ['ducks', null], ['burp', null], ['nest', null], ['gift', null], ['gift', 'nosuchthing'], ['somethingnew', null]]) {
    await ev(b, (k, item) => { game.home.set('bottle.b.devon', { id: 'p' + k + Math.random().toString(36).slice(2, 7), by: 'Devon', tok: 'x', t: 1, line: 'A line', put: k, item, at: [-46, -10.4, -227.48], yaw: 0.4, area: 'Somewhere on the far reef', mark: 'the arch', bet: 1 }); }, k, item); await wait(500);
    await ev(b, () => game.play.propose('bottle', { m: 'find', k: 'bottle.b.devon' })); await phase(b, 'run', 40000); const O = await openIt(b), s = await st(b), hat = await ev(b, () => { const h = game.hats.on(game.coop.partner ? game.net.slot : 0); return h && `${h.id} from ${h.why}`; });
    check(`in it: ${k}${item ? ' ' + item : ''}`, !!O && s.phase === 'end' && /Found in/.test(s.card) && (k !== 'hat' || hat === 'party from Devon'), k === 'hat' ? hat : s.card.match(/(Found on the way|A rare find) \/ ([^/]*)/)?.[2]); await over(b);
  }
  // left in the very middle of the letter: it is found all the same, and the hat is on
  await ev(b, () => { game.home.set(game.hats.key(game.coop.partner ? game.net.slot : 0), null); game.home.set('bottle.b.devon', { id: 'mid', by: 'Devon', tok: 'x', t: 1, line: 'A line', put: 'hat', item: 'cone', at: [-46, -10.4, -227.48], yaw: 0.4, area: 'x', mark: 'the arch', bet: 1 }); }); await wait(500);
  await ev(b, () => game.play.propose('bottle', { m: 'find', k: 'bottle.b.devon' })); await phase(b, 'run', 40000); await beside(b, 0.3); await wait(400); await key(b, 'KeyE'); await until(b, () => game.play.cur.ph === 'read', 20000); await over(b); await wait(500);
  const m = await ev(b, () => ({ gone: !game.home.get('bottle.b.devon'), hat: (game.hats.on(game.coop.partner ? game.net.slot : 0) || {}).id })); check('left in the middle of the letter: found all the same, and the hat is on', m.gone && m.hat === 'cone' && await clean(b), JSON.stringify(m));
  check('what is in it: no errors', !b.errs.length, b.errs.join(' | ')); await b.br.close();
}
// the sea stepped as fast as it goes, with the crude player in it, until something is so (an expression of c, the game) or so many seconds have gone
const sim = async (b, stop, max) => { for (let s = 0; s < max; s += 5) { const r = await ev(b, (stop) => { const G = game, L = G.play, over = new Function('c', 'L', 'return ' + stop); for (let i = 0; i < 150; i++) { const c = L.cur; if (L.phase !== 'run' || over(c, L)) return true; if (c.keep) break; c.robot(1 / 30); G.update(1 / 30); G.input.endFrame(); } return false; }, stop); if (r) return true; await wait(60); } return false; };
if (part === 'soak') {
  // the sea's own, opened over and over, each time with something else in it: does the page ever stand still?
  const b = await player('Christine'), N = +process.argv[4] || 40; let t = Date.now();
  for (let i = 0; i < N; i++) {
    await ev(b, (i) => game.play[i ? 'propose' : 'fromTitle']('bottle', { m: 'sea', i: i % 10 }), i); await phase(b, 'run', 150000); await beside(b, 0.3); await wait(400); await key(b, 'KeyE'); const ok = await until(b, () => game.play.cur.st === 'open', 9000); await sim(b, "c.st === 'end'", 60); const s = await st(b);
    if (!ok || s.st !== 'end') check(`round ${i}`, false, JSON.stringify(s)); await over(b); if (i % 10 === 9) { console.log(`${i + 1} opened, ${((Date.now() - t) / 10000).toFixed(1)} s each`); t = Date.now(); }
  }
  check('nothing stood still, no errors', !b.errs.length, b.errs.join(' | ')); process.exit(failed ? 1 : 0);
}
if (part === 'runs') {
  // hidden by the crude player, looked for by the crude player, over and over. The sea is stepped as fast as it goes, not watched
  const b = await player('Christine'), N = +process.argv[4] || 9, rows = [];
  for (let i = 0; i < N; i++) {
    const skill = [0.2, 0.5, 0.8][i % 3]; await ev(b, (s) => { window.__skill = s; }, skill);
    await ev(b, (first) => game.play[first ? 'fromTitle' : 'propose']('bottle', { m: 'hide', line: 'A line', put: 'ink', item: null }), !i); await phase(b, 'run', 150000); const t0 = await ev(b, () => game.play.t); await sim(b, "L.phase !== 'run' || c.st === 'end'", 200); const hid = await ev(b, () => game.play.t) - t0; if (!await until(b, () => game.play.cardUp, 9000)) { console.log('not hidden', JSON.stringify(await st(b)), await ev(b, () => { const c = game.play.cur, P = game.player.pos; return `${P.x.toFixed()},${P.y.toFixed(1)},${P.z.toFixed()} goal ${c.goal && c.goal.x.toFixed() + ',' + c.goal.z.toFixed()}`; })); await over(b); continue; }
    const k = await ev(b, () => { const p = game.bottlePost, o = p.out(); p.own.hid = []; p.own.tok = 'other' + Math.random(); const { k, ...r } = o; game.home.set(k, null); game.home.set('bottle.b.devon', { ...r, by: 'Devon' }); return o.mark; }); await over(b);
    await ev(b, () => game.play.propose('bottle', { m: 'find', k: 'bottle.b.devon' })); await phase(b, 'run', 40000); await sim(b, "c.st === 'open'", 480); const s = await st(b); rows.push({ skill, sec: s.sec });
    const end = await ev(b, () => { const c = game.play.cur, P = game.player.pos; return `${Math.round(c.far)} away, sure ${c.sure}, at ${P.x.toFixed()},${P.y.toFixed(1)},${P.z.toFixed()}, spot ${c.spot.x.toFixed()},${c.spot.z.toFixed()}`; });
    console.log(`eye ${skill}  hidden in ${hid.toFixed(0)} s by ${k}  found in ${(s.sec / 60) | 0}:${String(Math.round(s.sec % 60)).padStart(2, '0')}  holes ${s.holes}  swum over ${s.over}${s.st === 'open' ? '' : '  NOT FOUND, ' + end}`); await over(b);
  }
  for (const k of [0.2, 0.5, 0.8]) { const R = rows.filter((r) => r.skill === k).map((r) => r.sec).sort((x, y) => x - y); if (R.length) console.log(`eye ${k}: middle ${Math.round(R[R.length >> 1])} s, from ${Math.round(R[0])} to ${Math.round(R[R.length - 1])}`); }
  const B = [0, 0, 0]; for (const r of rows) B[r.sec < 60 ? 0 : r.sec <= 180 ? 1 : 2]++; console.log(`under a minute ${B[0]}, one to three ${B[1]}, over three ${B[2]};  errors: ${b.errs.join(' | ') || 'none'}`); process.exit(0);
}
console.log(failed ? `${failed} failed` : 'All of it holds'); process.exit(failed ? 1 : 0);
