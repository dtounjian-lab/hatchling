// Every screen of the game at the sizes of real laptop windows: takes a picture of each and measures it.
//   node tools/screens.mjs --base http://localhost:5181 --what title,life,intros [--sizes 1280x600,1000x650] [--only name,name] [--out .shots/screens]
//   node tools/screens.mjs --base http://localhost:8881 --what pair --games race,hide     (two windows: needs the room server)
// --what   title    the title and all that lies over it          life    the eight chapters, the day at sea, cards, pause, results
//          intros   the rules before a round, for one and for two    solo    a round alone, stepped by hand to its end card
//          pair     whole rounds in two windows, by robots
//          titles   the name of every chapter while the chapter begins, in real time, at every size: it touches no other words, no turtle and not
//                   the middle of the picture (what is found in one look only does not count: something may swim through)
//          titles2  the same in two windows of different sizes (needs the room server)
// What is measured, on every line of words and every plate that can be seen: words over words, words over the edge of a plate they do not
// belong to, anything past the edge of the window or cut off by its box, one word alone on a last line, tiles in uneven or crooked rows.
// The words are the longest there are (names of sixteen letters). Contact sheets: <out>/sheet-<what>-<size>.jpg. Exit code 1 if anything is wrong.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const base = arg('base', 'http://localhost:5181'), what = arg('what', 'title,life,intros').split(','), out = arg('out', '.shots/screens');
const SIZES = arg('sizes', '1280x600,1366x650,1536x730,1000x650').split(',').map((s) => s.split('x').map(Number));
const only = (arg('only', '') || '').split(',').filter(Boolean), games = (arg('games', '') || '').split(',').filter(Boolean);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(out, { recursive: true });
const all = [], open_ = [];
process.on('exit', () => { for (const b of open_) { try { b.process().kill(); } catch (e) { /* closed already */ } } });
const launch = async () => {
  const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 600000, defaultViewport: { width: SIZES[0][0], height: SIZES[0][1] },
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--window-size=1000,650', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
  open_.push(b); return b;
};

// ------------------------------------------------------------------ in the page
const KIT = () => {
  const ME = 'Maximiliana Wave', HER = 'Bartholomew Blue';
  const S = (window.S = { ME, HER });
  // (what fades in is there at once, and what is gone after a moment stays: every state is looked at when it stands)
  const css = document.createElement('style'); css.textContent = '*, *::before, *::after { transition: none !important; } #fade, #dark { display: none !important; } .toast { animation: none !important; } .play-end, .overlay { transition: none !important; }'; document.head.append(css);
  const $ = (q) => document.querySelector(q), $$ = (q) => [...document.querySelectorAll(q)];
  S.$ = $; S.$$ = $$; S.sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  S.type = (n) => { const e = document.getElementById('turtleName'); e.value = n; const C = document.getElementById('card'); C.classList.remove('show'); game.turtleName = n; };
  S.partner = (name) => ({ name, species: game.species, visible: true, pos: game.player.pos.clone(), size: 1 });
  // the words on the screen of play, as long as they come. (paused: nothing writes over them)
  S.hud = (o) => {
    const U = game.ui; game.paused = true; U.showHUD(true); game.photo && game.photo.on && game.photo.exit();
    document.getElementById('hudObjective').textContent = o.goal || ''; document.getElementById('hudObjective').style.opacity = 1; U.setName(`${ME}  ·  Kemp's Ridley`);
    U.compass(o.compass ? 0.6 : null, o.compass || ''); U.tips(o.tips || ''); U.prompt(''); U.prompt(o.prompt || ''); U.hold(o.hold ? 0.4 : null); U.harmony(o.harmony ?? null);
    U.setZone(o.zone || ''); U.setShells(o.shells || ''); document.getElementById('toasts').innerHTML = ''; const h = U.hush; U.hush = false; for (const t of o.toasts || []) U.toast(...[].concat(t)); U.hush = h;
    for (const t of $$('#toasts .toast')) { const c = t.cloneNode(true); t.replaceWith(c); }
    if (o.meters) U.meters(0.8, 0.6, 0.7, o.meters !== 'stamina', o.meters !== 'stamina', true); if (o.growth) U.growth(0.62, 'Young adult', true); if (o.diet) { U.lastDietKey = ''; U.diet(game.species, o.diet, true); }
    document.getElementById('zoneBanner').classList.remove('show'); clearTimeout(U.bannerTO); if (o.banner) { U.banner(...o.banner); clearTimeout(U.bannerTO); }
    const c = $('.shell-count'); if (c) c.classList.toggle('show', !!o.count);
  };
  // ---------------------------------------------------------------- the measuring
  const alpha = (c) => { const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) return 0; const p = m[1].split(/[ ,/]+/).filter(Boolean); return p.length > 3 ? parseFloat(p[3]) : 1; };
  const label = (e) => { const t = (e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 34), c = typeof e.className === 'string' ? e.className.trim().split(/\s+/)[0] : ''; return `${e.id ? '#' + e.id : c ? '.' + c : e.tagName.toLowerCase()}${t ? ` "${t}"` : ''}`; };
  S.measure = (roots, skip = '') => {
    const W = innerWidth, H = innerHeight, issues = [], seen = new Map();
    const sees = (e) => { // how much of it shows: opacity all the way up, or 0
      if (!e || e === document.documentElement) return 1;
      if (seen.has(e)) return seen.get(e);
      const s = getComputedStyle(e); let v = s.display === 'none' || s.visibility === 'hidden' ? 0 : parseFloat(s.opacity);
      if (v > 0) { const up = sees(e.parentElement); v = up === 0 ? 0 : v * up; }
      seen.set(e, v); return v;
    };
    const shows = (e) => { const s = getComputedStyle(e); return s.visibility !== 'hidden' && sees(e) > 0.12; };
    const inside = roots.flatMap((r) => $$(r)).filter((e, i, a) => a.indexOf(e) === i && !a.some((o) => o !== e && o.contains(e)));
    // (inside a list that scrolls only what is in its window counts)
    const windows = new Map(), windowOf = (e) => { if (!e || e === document.body) return null; if (windows.has(e)) return windows.get(e); const up = windowOf(e.parentElement); let v = up; if (/auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 2) { const r = e.getBoundingClientRect(); v = { l: r.left, r: r.right, t: Math.max(r.top, up ? up.t : -1e9), b: Math.min(r.bottom, up ? up.b : 1e9) }; } windows.set(e, v); return v; };
    const crop = (e, q) => { const w = windowOf(e.parentElement); return w ? { ...q, l: Math.max(q.l, w.l), r: Math.min(q.r, w.r), t: Math.max(q.t, w.t), b: Math.min(q.b, w.b) } : q; }, left_ = (q) => q.r - q.l > 2 && q.b - q.t > 2;
    const texts = [], plates = [], blockOf = (e) => { while (e.parentElement && /^inline(?!-)/.test(getComputedStyle(e).display)) e = e.parentElement; return e; };
    const blocks = new Map(), skipped = (e) => skip && e.closest(skip);
    for (const root of inside) {
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) { const p = n.parentElement; if (!n.data.trim() || !p || ['STYLE', 'SCRIPT', 'OPTION'].includes(p.tagName) || !shows(p) || skipped(p)) continue; const b = blockOf(p); if (!blocks.has(b)) blocks.set(b, []); blocks.get(b).push(n); }
      for (const e of [root, ...root.querySelectorAll('*')]) {
        if (e instanceof SVGElement && e.tagName !== 'svg') continue; if (!shows(e) || skipped(e)) continue;
        const s = getComputedStyle(e), r = e.getBoundingClientRect(); if (r.width < 6 || r.height < 3 || r.width * r.height > W * H * 0.72) continue;
        const face = alpha(s.backgroundColor) > 0.04 || s.backgroundImage !== 'none' || (parseFloat(s.borderTopWidth) > 0 && alpha(s.borderTopColor) > 0.05 && s.borderTopStyle !== 'none') || ['CANVAS', 'IMG', 'INPUT', 'SELECT'].includes(e.tagName) || (e.tagName === 'svg' && r.width < 90 && !e.closest('.hud-growth, .hud-hold'));
        if (face && !/^(I|U)$/.test(e.tagName) && !e.matches('.bg-sea')) { const q = crop(e, { l: r.left, r: r.right, t: r.top, b: r.bottom }); if (left_(q)) plates.push({ e, r: { left: q.l, right: q.r, top: q.t, bottom: q.b } }); }
        // a box that scrolls, or cuts words off
        if (e.scrollHeight > e.clientHeight + 2 && /auto|scroll/.test(s.overflowY) && !e.matches('.album-list, .album-entry')) issues.push(['scrolls', `${label(e).slice(0, 40)} by ${e.scrollHeight - e.clientHeight}`]);
        if (e.scrollWidth > e.clientWidth + 1 && s.overflowX !== 'visible' && e.clientWidth && (e.textContent || '').trim() && !e.matches('.bg-view')) issues.push(['cut off', `${label(e)} is ${e.scrollWidth - e.clientWidth} too wide`]);
      }
    }
    for (const [b, nodes] of blocks) {
      const R = document.createRange(), lines = [], words = [];
      for (const n of nodes) for (const m of n.data.matchAll(/\S+/g)) { R.setStart(n, m.index); R.setEnd(n, m.index + m[0].length); for (const r of R.getClientRects()) if (r.width > 0.5) words.push({ l: r.left, r: r.right, t: r.top, b: r.bottom, w: m[0] }); }
      for (const q of words) { const L = lines.find((x) => Math.min(x.b, q.b) - Math.max(x.t, q.t) > 0.5 * Math.min(x.b - x.t, q.b - q.t)); if (L) { L.l = Math.min(L.l, q.l); L.r = Math.max(L.r, q.r); L.t = Math.min(L.t, q.t); L.b = Math.max(L.b, q.b); L.n++; } else lines.push({ ...q, n: 1 }); }
      if (!lines.length) continue;
      lines.sort((x, y) => x.t - y.t); const seenLines = lines.map((x) => crop(b, x)).filter(left_); if (!seenLines.length) continue; texts.push({ e: b, lines: seenLines, words });
      // (the row of an inline flex box is not a wrapped sentence)
      const s = getComputedStyle(b), flow = !/flex|grid/.test(s.display), last = lines[lines.length - 1], wide = Math.max(...lines.map((x) => x.r - x.l));
      if (flow && lines.length > 1 && words.length > 3 && last.n === 1 && last.r - last.l < wide * 0.42 && !b.querySelector('br')) issues.push(['a word alone', label(b)]);
      if (flow && lines.length > 1 && (!b.closest('.play-end') || b.closest('.pe-cells b')) && b.closest('.pe-cells b, button, .label, .eyebrow, .chip, kbd, .play-key, .pb-mid, .pp-t b, h2') && !b.querySelector('br, small')) issues.push(['wraps', label(b)]);
      for (const x of lines) {
        if (x.l < -0.5 || x.r > W + 0.5 || x.t < -1 || x.b > H + 1) { let sc = b, ok = false; while ((sc = sc.parentElement)) if (/auto|scroll/.test(getComputedStyle(sc).overflowY)) ok = true; if (!ok) { issues.push(['past the edge', `${label(b)} (${Math.round(x.l)}, ${Math.round(x.t)} to ${Math.round(x.r)}, ${Math.round(x.b)})`]); break; } }
      }
      for (let p = b.parentElement; p && p !== document.body; p = p.parentElement) { const q = getComputedStyle(p); if (q.overflowX === 'visible' && q.overflowY === 'visible') continue; const r = p.getBoundingClientRect(); if (/hidden|clip/.test(q.overflowY) && seenLines.some((x) => x.b > r.bottom + 2 || x.t < r.top - 2 || x.r > r.right + 1.5 || x.l < r.left - 1.5)) { issues.push(['cut off', `${label(b)} by ${label(p).slice(0, 24)}`]); break; } }
    }
    for (const { e, r } of plates) if ((r.left < -1 || r.right > W + 1 || r.top < -1 || r.bottom > H + 1) && !e.closest('.play-pins, .album-list, .photo-frame, .bottle-finder')) { let sc = e, ok = false; while ((sc = sc.parentElement)) if (/auto|scroll|hidden/.test(getComputedStyle(sc).overflowY)) ok = true; if (!ok) issues.push(['past the edge', `plate ${label(e)}`]); }
    const near = (a, b, mx, my) => a.l + mx < b.r - mx && b.l + mx < a.r - mx && a.t + my < b.b - my && b.t + my < a.b - my;
    const tight = (x) => { const q = (x.b - x.t) * 0.17; return { l: x.l, r: x.r, t: x.t + q, b: x.b - q }; };
    for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
      const A = texts[i], B = texts[j]; if (A.e.contains(B.e) || B.e.contains(A.e)) continue;
      if (A.lines.some((x) => B.lines.some((y) => near(tight(x), tight(y), 0, 0)))) issues.push(['words over words', `${label(A.e)} and ${label(B.e)}`]);
    }
    for (const T of texts) for (const P of plates) {
      if (P.e.contains(T.e) || T.e.contains(P.e) || (T.e.closest('.sweep-ba') && P.e.closest('.sweep-ba'))) continue; // (two prints that lie across each other)
      const r = { l: P.r.left, r: P.r.right, t: P.r.top, b: P.r.bottom };
      if (T.lines.some((x) => near(tight(x), r, 0.5, 0.5))) issues.push(['words over a plate', `${label(T.e)} and ${label(P.e)}`]);
    }
    for (let i = 0; i < plates.length; i++) for (let j = i + 1; j < plates.length; j++) {
      const A = plates[i], B = plates[j]; if (A.e.contains(B.e) || B.e.contains(A.e) || A.e.closest('.play-pins, .sweep-ba, .bc-f') || B.e.closest('.play-pins, .sweep-ba, .bc-f')) continue;
      const a = { l: A.r.left, r: A.r.right, t: A.r.top, b: A.r.bottom }, b = { l: B.r.left, r: B.r.right, t: B.r.top, b: B.r.bottom };
      if (near(a, b, 1.5, 1.5)) issues.push(['plates cross', `${label(A.e)} and ${label(B.e)}`]);
    }
    // tiles in rows: as even as they come, all as wide as each other, every row in the middle
    const ROWS = ['.title-dock:.guide-btn', '.play-title:.pt-row button', '.pp-box:.pp-t', '.bg-times:.bg-tile', '.bg-weathers:.bg-tile', '.ss-patterns:.ss-tile', '.ss-colors:.ss-dot', '.ss-finishes:.ss-chip', '.results-grid:.res', '.pe-cells:div', '.breach-nums:i', '.bb-row:div', '.bk-tiles:.bk-t', '.album-group:.plate'];
    for (const q of ROWS) { const [box, tile] = q.split(':'); for (const b of $$(box)) {
      if (!inside.some((r) => r.contains(b)) || !shows(b)) continue;
      const R = [...b.querySelectorAll(tile)].filter((e) => shows(e) && e.offsetWidth).map((e) => e.getBoundingClientRect()); if (R.length < 2) continue;
      const rows = []; for (const r of R) { const L = rows.find((x) => Math.abs(x.t - (r.top + r.bottom) / 2) < r.height * 0.45); if (L) { L.n++; L.l = Math.min(L.l, r.left); L.r = Math.max(L.r, r.right); } else rows.push({ t: (r.top + r.bottom) / 2, n: 1, l: r.left, r: r.right }); }
      const own = !!b.querySelector('.pp-row.own'), N = rows.map((x) => x.n).slice(0, own ? -1 : undefined);
      if (Math.max(...N) - Math.min(...N) > 1) issues.push(['uneven rows', `${box} ${rows.map((x) => x.n).join(' and ')}`]);
      const c = rows.map((x) => (x.l + x.r) / 2); if (Math.max(...c) - Math.min(...c) > 2) issues.push(['a row off the middle', `${box} ${rows.map((x) => x.n).join(' and ')}`]);
    } }
    return [...new Map(issues.map((x) => [x.join(), x])).values()];
  };
  // ---------------------------------------------------------------- the name of a chapter over the picture
  // where every turtle that is played is seen: points of her skin, in pixels (boxes round her flippers were twice as wide as she is)
  S.turtles = () => {
    const out = [], c = game.camera, v = c.position.clone(), z = v.clone();
    game.players.forEach((P, who) => {
      if (!P || !P.model || !P.visible || !P.model.group.visible) return; const pts = [];
      P.model.group.traverse((o) => {
        if (!o.isMesh || !o.geometry) return; for (let q = o; q; q = q.parent) if (!q.visible) return;
        const A = o.geometry.attributes.position, st = Math.max(1, Math.floor(A.count / 260));
        for (let i = 0; i < A.count; i += st) { v.fromBufferAttribute(A, i).applyMatrix4(o.matrixWorld); z.copy(v).applyMatrix4(c.matrixWorldInverse); if (z.z > -c.near) continue; v.project(c); pts.push([(v.x + 1) * innerWidth / 2, (1 - v.y) * innerHeight / 2]); }
      });
      if (pts.length) out.push({ who: who ? 'the other turtle' : 'her', pts });
    });
    return out;
  };
  // looks ten times a second for as long as the title is up. Whatever is found in two looks or more is told
  S.title = () => new Promise((done) => {
    const C = document.getElementById('card'), seen = new Map(), t0 = performance.now(); let up = 0, n = 0, box = null, her = null;
    const word = /card-|#card/, look = () => {
      const on = C.classList.contains('show'); if (on && !up) up = performance.now(); if ((up && !on) || performance.now() - t0 > 60000) { done({ issues: [...seen].filter(([, k]) => k > 1).map(([k, c]) => [k.split('|')[0], `${k.split('|')[1]} in ${c} of ${n} looks`]), ms: Math.round(performance.now() - up), n, box, her }); return; }
      if (on && !game.frozen && (game.ui.fadeValue || 0) < 1) {
        n++; const W = innerWidth, H = innerHeight, tell = (k, t) => seen.set(`${k}|${t}`, (seen.get(`${k}|${t}`) || 0) + 1);
        for (const [k, t] of S.measure(['#card', '#hud', '.mate-tag', '.fin-tag', '.net-line', '.coop-pop', '.today-tag', '.ringtag', '.hunt'])) if (word.test(t)) tell(k, t);
        // (the letters themselves, not the empty box beside a short line)
        const R = document.createRange(), L = []; for (const e of C.children) { if (!e.textContent) continue; R.selectNodeContents(e); for (const r of R.getClientRects()) if (r.width > 1) L.push({ l: r.left, r: r.right, t: r.top + r.height * 0.12, b: r.bottom - r.height * 0.12 }); }
        if (!L.length) { requestAnimationFrame(() => setTimeout(look, 100)); return; }
        box = [Math.min(...L.map((q) => q.l)), Math.min(...L.map((q) => q.t)), Math.max(...L.map((q) => q.r)), Math.max(...L.map((q) => q.b))].map(Math.round);
        const hit = (q) => L.some((x) => x.l < q.r && q.l < x.r && x.t < q.b && q.t < x.b), T = S.turtles();
        for (const q of T) if (q.pts.some(([x, y]) => hit({ l: x - 6, r: x + 6, t: y - 6, b: y + 6 }))) tell('the title over a turtle', q.who);
        if (hit({ l: W * (C.classList.contains('right') ? 0.22 : 0.36), r: W * (C.classList.contains('right') ? 0.64 : 0.78), t: H * 0.1, b: H * 0.9 })) tell('the title in the middle of the picture', 'text');
        const me = T.find((q) => q.who === 'her'); if (me) { const X = me.pts.map((q) => q[0]), Y = me.pts.map((q) => q[1]); her = [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)].map(Math.round); }
      }
      setTimeout(look, 100);
    }; look();
  });
};

// ------------------------------------------------------------------ looking
const pics = {}; // what|size -> [file, name]
async function look(page, group, name, roots, o = {}) {
  for (const [w, h] of o.sizes || SIZES) {
    await page.setViewport({ width: w, height: h }); await wait(o.settle ?? 240);
    if (o.each) await page.evaluate(o.each);
    const found = await page.evaluate((r, s) => S.measure(r, s), roots, o.skip || ''), size = `${w}x${h}`;
    const file = `${out}/${size}/${name}.jpg`; fs.mkdirSync(`${out}/${size}`, { recursive: true });
    await page.screenshot({ path: file, type: 'jpeg', quality: 80 });
    (pics[`${group}-${size}`] ||= []).push([file, name, found.length]);
    for (const [k, t] of found) all.push({ group, name, size, k, t });
  }
}
const wanted = (n) => !only.length || only.some((q) => n.includes(q));
async function sheets(br) {
  const p = await br.newPage();
  for (const k in pics) {
    const cols = Math.min(4, Math.max(2, Math.ceil(Math.sqrt(pics[k].length)))), cw = cols > 3 ? 560 : 640;
    for (let part = 0; part * 16 < pics[k].length; part++) {
      const L = pics[k].slice(part * 16, part * 16 + 16);
      await p.setViewport({ width: cols * (cw + 10) + 10, height: 800 });
      await p.setContent(`<body style="margin:0;padding:10px;background:#333;display:flex;flex-wrap:wrap;gap:10px;font:14px sans-serif;color:#fff">${L.map(([f, n, bad]) => `<div style="width:${cw}px"><img src="data:image/jpeg;base64,${fs.readFileSync(f).toString('base64')}" style="width:100%;display:block"><span style="color:${bad ? '#ff9d86' : '#cfe'}">${n}${bad ? `  (${bad})` : ''}</span></div>`).join('')}</body>`);
      await p.screenshot({ path: `${out}/sheet-${k}${part ? '-' + (part + 1) : ''}.jpg`, type: 'jpeg', quality: 78, fullPage: true });
    }
  }
  await p.close();
}

// ------------------------------------------------------------------ the states
const TITLE = [
  ['title', ['#title'], () => { S.type(S.ME); }],
  ['title-lineage', ['#title'], () => { document.getElementById('lineageLine').classList.remove('hidden'); document.getElementById('lineageText').textContent = `Daughter of ${S.HER}\u00a0· generation 12\u00a0· a nest on the open beach\u00a0· strong like her father`; const c = document.getElementById('carryBtn'); c.classList.remove('hidden'); c.innerHTML = `Carry on with ${S.ME}<small>Chapter VII · The Journey Home</small>`; game.ui.fitTitle(); }],
  ['title-reef', ['#title'], () => { document.getElementById('carryBtn').classList.add('hidden'); const b = document.getElementById('togetherBtn'); if (!S.$('.together-row')) { const row = document.createElement('div'); row.className = 'together-row'; b.before(row); const r = document.createElement('button'); r.className = 'together'; r.textContent = 'Back to our reef'; row.append(b, r); } game.ui.fitTitle(); }],
  ['title-room', ['#title'], () => { S.$('.together-row').classList.add('hidden'); document.getElementById('coopPanel').classList.remove('hidden'); document.getElementById('coopLink').value = 'https://hatchling-next.my-labs.workers.dev/?room=k3j5h7g9'; document.getElementById('coopStatus').textContent = 'Room open. Send the link, then begin whenever you like'; game.ui.fitTitle(); }],
  ['title-both', ['#title'], () => { const e = document.getElementById('coopStatus'); e.classList.add('ok'); e.textContent = `${S.HER} is here and has begun. Begin to join her`; const T = game.today; S.foot = S.$('.today-foot').textContent; S.$('.today-foot').textContent = `${S.HER} is out there now, by night · 128 stamps so far · 3 cuttings to plant`; T.goBtn.querySelector('b').textContent = `Join ${S.HER}`; T.goBtn.classList.add('join'); T.nightBtn.classList.add('hidden'); game.ui.fitTitle(); }],
  ['title-bottle', ['#title'], async () => { const m = await import('/src/play/bottle-ui.js').catch(() => null); if (m) m.dress(); document.querySelectorAll('.bottle-strip').forEach((e) => e.remove()); const b = document.createElement('button'); b.className = 'bottle-strip'; b.innerHTML = `${S.$('.guide-btn[data-id=bottle] svg').outerHTML}<span><b>A bottle from ${S.HER}</b><small>${S.HER} found yours in 12:34, and left you this</small></span><em>Go and look</em>`; const d = S.$('.title-dock'); d.before(b); game.ui.fitTitle(); }],
  ['title-about', ['#title'], () => { document.querySelectorAll('.bottle-strip').forEach((e) => e.remove()); const T = game.today; T.goBtn.querySelector('b').textContent = "Swim today's sea"; T.goBtn.classList.remove('join'); T.nightBtn.classList.remove('hidden'); S.$('.today-foot').textContent = S.foot; document.getElementById('coopPanel').classList.add('hidden'); S.$('.together-row').classList.remove('hidden'); document.getElementById('aboutBtn').click(); }],
  ...[1, 2, 3, 4].map((i) => [`title-kind-${i}`, ['#title'], () => { document.getElementById('spNext').click(); }]),
  ['title-kind-words', ['#title'], () => { document.getElementById('aboutBtn').click(); const h = document.getElementById('hitchName'); if (h) { h.textContent = 'Remora'; document.getElementById('hitchNote').textContent = 'It joins her at sea'; } game.ui.fitTitle(); }],
  ['title-games', ['#gamesSheet'], () => { document.getElementById('gamesBtn').click(); }],
  ['title-keys', ['#keysSheet'], () => { S.$('#gamesSheet .t-close').click(); document.getElementById('keysBtn').click(); }],
  ['begins', ['#beginning'], () => { S.$('#keysSheet .t-close').click(); game.begins.draw(); game.begins.show(true); }],
  ['begins-theirs', ['#beginning'], () => { S.$('#beginning .bg-line').textContent = `${S.HER} is already on her way under this sky`; document.getElementById('bgGo').textContent = `Join ${S.HER}`; }],
  ['shell', ['#shellshop'], () => { game.begins.show(false); game.shellshop.show(true); game.shellshop.set({ p: 'waves' }); }],
  ['book', ['.album'], () => { game.shellshop.show(false); game.album.open(); }, 900],
  ['book-2', ['.album'], () => { S.$$('.album-tab')[1].click(); }, 500],
  ['book-3', ['.album'], () => { S.$$('.album-tab')[2].click(); }, 500],
  ['book-4', ['.album'], () => { S.$$('.album-tab')[3].click(); }, 500],
  ['bottle-home', ['.bottle-ask'], () => { game.album.close(); game.play.fromTitle('bottle'); }, 500],
  ['bottle-write', ['.bottle-ask'], () => { const B = game.bottlePanel; B.post.other = () => S.HER; B.view = 'write'; B.line = 'This is where the grouper laughed at us, do you remember it'; B.draw(); }, 200],
  ['title-note', ['#title'], () => { game.bottlePanel.view = 'home'; game.bottlePanel.close(); game.ui.note('This browser is drawing without the graphics chip, so everything will be slow. In Chrome: Settings, System, turn on "Use graphics acceleration when available", then relaunch'); }],
];
const cards = (i) => [`card-${i}`, ['#card'], `(() => { S.hud({}); game.ui.showHUD(false); const m = [
  ['Chapter I', 'Hatching', 'Deep in the night on Casey Key, with thunder far out over the Gulf, something stirs'], ['Chapter II', 'The Run to the Sea', 'The sun stands high and the sand is warm. Run for the bright water before the gulls see you'], ['Chapter III', 'Breaking the Surf', 'First light breaks over the dunes behind you. The sea pushes back. Push harder'],
  ['Chapter VII', 'The Journey Home', 'The earth itself remembers the way back to Casey Key'], ['Today', 'A day at sea', 'Three small things to do, in any order. No hurry']][${i}]; document.getElementById('cardNum').textContent = m[0]; document.getElementById('cardTitle').textContent = m[1]; document.getElementById('cardSub').textContent = m[2]; document.getElementById('card').classList.add('show'); document.getElementById('line').classList.remove('show'); })()`];
const HUD = ['#hud', '.hunt', '.hunt-map', '.today-photo', '.photo-bar', '#ringbeat', '.mate-tag', '.ringtag'];
// (chapter, the state, what is written)
const LIFE = [
  [0, 'c1-egg', { goal: 'Cut your way out of the egg, Maximiliana Wave', prompt: 'Hold Space to push', hold: 1 }],
  [0, 'c1-climb', { goal: 'Dig up through the sand with your siblings', prompt: 'Hold W or ↑ to climb', tips: '<b>Mouse</b> look around<br><b>W</b> or <b>Space</b> climb<br><b>V</b> change view', toasts: [['The roof is giving way. Keep climbing!', 'gold']] }],
  [1, 'c2-run', { goal: 'Reach the Gulf. Head for the moonlit surf', meters: 'stamina', shells: '4 of 12 siblings in the sea', count: 1, tips: '<b>W A S D</b> or <b>arrows</b> crawl<br><b>Mouse</b> look around<br><b>Shift</b> scramble', toasts: [['A neighbor saw the hatchlings and switched off the porch light', 'good'], ['Bartholomew Blue is still on the beach. The sea waits for you both', 'good']], banner: ['The full moon is going down over the Gulf', 'Follow it to the water before the gulls wake'], zone: 'Casey Key' }],
  [1, 'c2-caught', { goal: 'The beach is yours. Look for shells, or swim out when you are ready', meters: 'stamina', prompt: 'A gull has you! Tap Space', hold: 1, zone: 'Casey Key' }],
  [2, 'c3-surf', { goal: 'A riptide. Just keep swimming out to sea', meters: true, tips: '<b>Mouse</b> steer<br><b>W</b> or <b>↑</b> swim<br><b>C</b> dive under waves<br><b>Space</b> rise<br><b>Shift</b> dash', toasts: [['Tumbled by a wave. Dive under the next one', 'bad'], ['Bartholomew Blue leads the way', 'good']], prompt: 'Low on air. Surface to breathe', zone: 'The surf' }],
  [3, 'c4-grow', { goal: 'She has outgrown these waters. Swim on to The Sargasso Drift', compass: 'The Sargasso Drift  ·  648 m', meters: true, growth: true, diet: 0.3, zone: 'The Sargasso Drift', shells: 'Shells 12 / 40', count: 1, tips: 'Follow the compass to food<br>It sparkles when you are close<br>Avoid plastic<br><b>Space</b> up for air', toasts: [['Golden jellyfish are her favorite meal. The clear ones only drift by', 'good'], ['Plastic. It fills the belly but feeds nothing', 'bad']], prompt: 'Tap Space to break free', hold: 1 }],
  [3, 'c4-drop', { goal: 'Something is glowing far below. Follow the compass, if you dare', compass: 'The drop  ·  100 m below her', meters: true, growth: true, diet: 0.8, zone: 'The open Gulf', banner: ['The Jellyfish Trench', 'A river of light runs down into the dark'] }],
  [3, 'c4-eat', { goal: 'Eat and grow  ·  12 meals to large juvenile', compass: 'Food  ·  88 m below her', meters: true, growth: true, diet: 0.8, zone: 'The reef', toasts: [['Maximiliana Wave has grown: Large juvenile', 'gold'], ['Fossil shark tooth  ·  12 / 40', 'gold']] }],
  [4, 'c5-gather', { goal: 'Lead them. Turn, climb and dive together', harmony: 0.4, meters: true, tips: 'Swim into the school<br>Lead them: turn, climb and dive<br>They will follow you', zone: 'The gathering', banner: ['The Gathering', 'You are not alone out here'] }],
  [5, 'c6-mate', { goal: 'Choose her mate', prompt: 'Two males turn toward you  ·  A the swift young one  ·  D the big old one', toasts: [['The big old male. Her daughters will be hard to hold', 'gold']] }],
  [6, 'c7-home', { goal: 'Follow the pull of the coast where you were born', compass: 'Home  ·  1248 m', meters: true, diet: 1, zone: 'The boat channel', tips: 'Follow the shimmer and the compass<br>Dive under boats and nets<br>Red glow means a boat is coming', toasts: [['Tangled in a ghost net! Break free before your air runs out', 'bad'], ['Free. Ghost nets drift for years, catching everything they touch', 'good']], banner: ['Help', "A young Kemp's Ridley is trapped. Swim over and tear her free"] }],
  [7, 'c8-choose', { goal: 'Return to the sand where you were born', zone: 'Casey Key', tips: '<b>By the dunes</b> every egg stays dry, but her hatchlings crawl far<br><b>On the open beach</b> a short dash to the sea, but the tide may take some' }],
  [7, 'c8-lay', { goal: 'Cover and hide the nest', prompt: 'Hold Space to lay your eggs  ·  108', hold: 1, zone: 'Casey Key' }],
  [8, 'day', { goal: "A young ridley is caught in a ghost net at the reef's edge. Hold E beside each of its three strands", compass: 'The reef garden  ·  1248 m', meters: true, zone: 'The Sargasso Drift', tips: '<b>Tab</b> the next thing to do<br><b>E</b> bite a strand, plant a cutting<br><b>T</b> play a game<br><b>P</b> the camera<br><b>Esc</b> pause, and the way back to the beach', toasts: [['Bartholomew Blue is still finishing the last round. Pick it again to start anyway', 'good'], ['Stamped. A cutting for the reef garden', 'gold']] }],
  [8, 'day-2', { goal: 'Ring the sparkling jellyfish of the trench in the order of the dots', compass: 'The captain\'s cabin  ·  648 m', meters: true, zone: 'The Jellyfish Trench', prompt: 'Hold E to bite through the strand', hold: 1, banner: ['A strand at a time', 'She swims free, back to the open water she came from'] }],
];

const boot = async (p, url) => {
  await p.evaluateOnNewDocument(() => { const WS = window.WebSocket; window.WebSocket = function (u, q) { if (String(q || '').startsWith('vite')) return { addEventListener() {}, removeEventListener() {}, send() {}, close() {}, readyState: 0 }; return q === undefined ? new WS(u) : new WS(u, q); }; window.WebSocket.prototype = WS.prototype; for (const k of ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED']) window.WebSocket[k] = WS[k]; });
  p.on('pageerror', (e) => console.log('page error', String(e).slice(0, 300)));
  await p.goto(base + url); await p.waitForFunction(() => window.game && game.player && window.bench && (game.state === 'title' || game.chapter), { timeout: 150000 }); await p.evaluate(KIT); await p.evaluate(() => document.fonts.ready.then(() => 1));
};
const run = (p, f) => (typeof f === 'string' ? p.evaluate(f) : p.evaluate(f));

const br = await launch(), page = await br.newPage();
if (what.includes('title')) {
  await boot(page, '/?nolock&mute&fresh&q=low&apart'); await wait(800);
  for (const [name, roots, f, ms] of TITLE) { await run(page, f); if (ms) await wait(ms); if (wanted(name)) await look(page, 'title', name, roots, { skip: name.startsWith('book') ? '.plate-art' : '' }); }
}
if (what.includes('life')) {
  await boot(page, '/?nolock&mute&fresh&q=low&ch=1'); await wait(500);
  let at = 1;
  for (const [ch, name, o] of LIFE) {
    if (!wanted(name)) continue;
    if (ch !== at) { await page.evaluate(async (c) => { game.paused = false; game.ui.card = game.ui.line = async () => {}; if (c === 8) { game.today.outingDay = game.today.day; } game.goto(c); }, ch); await page.waitForFunction((c) => game.chapterIndex === c && !game.frozen && game.travelTo === null, { timeout: 90000 }, ch); at = ch; await wait(900); }
    await page.evaluate((q) => S.hud(q), o); await look(page, 'life', name, HUD);
  }
  if (wanted('hunt')) {
    await page.evaluate(() => { S.hud({ goal: 'Bring up the bosun\'s whistle. It lies in the freighter, in the captain\'s cabin at the stern', compass: 'The freighter  ·  648 m', meters: true, zone: 'The freighter' }); const H = document.querySelector('.hunt'); H.classList.remove('hidden'); H.querySelector('#huntPips').innerHTML = '<i class="on" style="--c:#f66"></i><i style="--c:#6f6"></i><i style="--c:#66f"></i><i style="--c:#ff6"></i><i style="--c:#6ff"></i>'; H.querySelector('#huntBody').innerHTML = ['Where the captain slept, under the window at the stern', 'Beside the boiler, where it was always warm', 'High in the wheelhouse, where the wheel still turns', 'In the hold that carried the lumber, against the hull', 'Under the ladder the crew ran up when the bell rang'].map((t) => `<p>${t}</p>`).join('') + '<p class="key"><b>M</b> the chart</p>'; });
    await look(page, 'life', 'hunt', HUD);
    await page.evaluate(() => { document.querySelector('.hunt').classList.add('hidden'); document.querySelector('.hunt-map').classList.remove('hidden'); S.hud({}); }); await look(page, 'life', 'hunt-map', ['.hunt-map']);
    await page.evaluate(() => document.querySelector('.hunt-map').classList.add('hidden'));
  }
  if (wanted('day-end')) { await page.evaluate(() => { game.ui.showHUD(false); const T = game.today; T.missions = T.missions.length ? T.missions : []; T.endCard.querySelector('.eyebrow').textContent = 'Today · Wednesday, December 26'; T.endCard.querySelector('.today-end-stamps').innerHTML = ['The bosun\'s whistle', 'A portrait of the barracuda', 'A ridley in a ghost net'].map((n) => `<div class="today-m on"><i class="stamp"></i><span>${n}</span></div>`).join(''); T.endCard.querySelector('.today-end-line').textContent = 'Three cuttings wait to be planted in the reef garden, in the clearing past the first ledge'; T.endCard.classList.add('show'); }); await look(page, 'life', 'day-end', ['.today-end']); await page.evaluate(() => game.today.endCard.classList.remove('show')); }
  if (wanted('photo')) { await page.evaluate(() => { game.paused = false; game.state = 'play'; game.photo.enter(); game.today.photoLine.classList.remove('hidden'); game.today.photoLine.textContent = 'Fill the frame with the barracuda. She hangs over the first ledge, in the morning'; }); await wait(300); await look(page, 'life', 'photo', ['.photo-bar', '.today-photo']); await page.evaluate(() => { game.photo.exit(); game.today.photoLine.classList.add('hidden'); game.paused = true; }); }
  if (wanted('ringbeat')) { await page.evaluate(() => { S.hud({ meters: true }); document.body.classList.add('ringing'); const e = document.getElementById('ringbeat'); if (e) { e.classList.add('show'); const q = e.querySelector('p'); if (q) q.textContent = 'Pull when the rings meet, both of you'; } }); await look(page, 'life', 'ringbeat', ['#ringbeat', '#toasts']); await page.evaluate(() => { document.body.classList.remove('ringing'); const e = document.getElementById('ringbeat'); if (e) e.classList.remove('show'); }); }
  for (const [n, set] of [['pause-day', () => { document.body.classList.add('outing'); game.today.beachBtn.classList.remove('hidden'); game.today.joinBtn.classList.remove('hidden'); game.today.joinBtn.textContent = `Join ${S.HER} at today's sea`; }], ['pause-life', () => { document.body.classList.remove('outing'); game.today.beachBtn.classList.add('hidden'); }]]) if (wanted(n)) { await page.evaluate(() => { game.ui.showHUD(false); game.ui.pause(true); }); await page.evaluate(set); await look(page, 'life', n, ['#pause']); }
  await page.evaluate(() => { game.ui.pause(false); game.today.joinBtn.classList.add('hidden'); });
  for (let i = 0; i < 5; i++) { const [n, r, f] = cards(i); if (wanted(n)) { await run(page, f); await look(page, 'life', n, r); } }
  if (wanted('line')) { await page.evaluate(() => { document.getElementById('card').classList.remove('show'); document.getElementById('lineText').textContent = 'She will not come back to this beach for twenty five years. When she does, she will know it'; document.getElementById('line').classList.add('show'); }); await look(page, 'life', 'line', ['#line']); }
  if (wanted('results')) {
    await page.evaluate(() => { document.getElementById('card').classList.remove('show'); document.getElementById('line').classList.remove('show'); game.turtleName = S.ME; Object.assign(game.stats, { nested: true, site: 'beach', sire: 'strong', plastic: 3, eggs: 108, siblingsTotal: 12, siblingsSaved: 7, rescued: true, playTime: 1432, eaten: 128, seashells: 64, deaths: 3, caught: 4 }); game.finish(); }); await wait(600);
    await look(page, 'life', 'results', ['#results']);
  }
}
if (what.includes('intros') || what.includes('solo')) {
  await boot(page, '/?nolock&mute&fresh&q=low&ch=8'); await wait(500);
  const ids = await page.evaluate(() => { S.type(S.ME); return [...document.querySelectorAll('.pp-t')].map((e) => e.dataset.id); });
  if (what.includes('intros') && wanted('pick')) { await page.evaluate(() => { game.play.showPick(true); document.querySelector('.pp-foot').textContent = `${S.HER} comes too  ·  T to close`; }); await look(page, 'games', 'pick', ['.play-pick']); await page.evaluate(() => game.play.showPick(false)); }
  for (const id of ids) {
    if ((games.length && !games.includes(id)) || ['cove', 'bottle'].includes(id)) continue;
    await page.evaluate((x) => { game.paused = false; game.play.propose(x); }, id);
    const there = await page.waitForFunction(() => game.play.phase === 'count' && !game.play.busy, { timeout: 60000 }).then(() => 1, () => 0); if (!there) { console.log('did not start', id); continue; }
    if (what.includes('intros') && wanted(`intro-${id}`)) {
      await wait(500); await page.evaluate(() => { game.paused = true; game.play.count.className = 'play-count show'; game.play.count.textContent = '3'; });
      const pins = () => { game.play.drawPins(); };
      await look(page, 'games', `intro-${id}-one`, ['#hud'], { each: pins });
      // (and as it stands for two)
      await page.evaluate(() => { const L = game.play, m = L.cur.constructor.meta; S.nm = L.name; L.name = (s) => (s === 0 ? S.ME : S.HER); L.intro.children[1].textContent = m.line; L.intro.children[2].innerHTML = m.keys || ''; L.intro.children[3].textContent = `${S.HER} is calling you`; L.score({ v: '12', k: 0.6 }, { v: '9', k: 0.4, hot: true }, '1:23'); });
      await look(page, 'games', `intro-${id}-two`, ['#hud'], { each: pins });
      await page.evaluate(() => { const L = game.play; L.name = S.nm; game.paused = false; });
    }
    if (what.includes('solo') && wanted(`solo-${id}`)) {
      await page.evaluate(() => { game.paused = true; const L = game.play, u = (L.bot = () => { const L2 = game.play; if (L2.cur && L2.cur.robot && (L2.phase === 'run' || L2.phase === 'count')) L2.cur.robot(0.05); }); S.on = (sec) => { const n = Math.round(sec * 20); for (let i = 0; i < n && game.play.phase !== 'end'; i++) { u(); game.step(0.05); } if (game.play.t > 1) game.play.count.classList.remove('show'); }; });
      for (const [i, sec] of [[1, 14], [2, 22]]) { await page.evaluate((x) => S.on(x), sec); if (await page.evaluate(() => game.play.phase) !== 'run') break; await look(page, 'games', `solo-${id}-${i}`, ['#hud'], { each: () => { const P = game.play, g = P.on; if (g && g.bub && g.C) g.bub(0, g.C[P.me]); P.drawPins(); } }); } // (what he says is laid out for this size as well, as in every frame of the game)
      for (let i = 0; i < 14 && await page.evaluate(() => { S.on(12); return game.play.phase; }) !== 'end'; i++);
      await page.evaluate(() => { game.paused = false; }); await page.waitForFunction(() => game.play.cardUp, { timeout: 25000 }).catch(() => console.log('no card', id)); await wait(1500);
      await look(page, 'games', `solo-${id}-card`, ['.play-end', '.play-key', '.play-esc']);
    }
    await page.evaluate(() => { game.paused = false; game.play.quit(); }); await wait(500);
  }
}
if (what.includes('pair')) {
  const br2 = await launch(), b = await br2.newPage(), room = 'scr' + Math.random().toString(36).slice(2, 8), SZ = SIZES;
  await boot(page, `/?nolock&mute&q=low&room=${room}&pid=alpha`); await boot(b, `/?nolock&mute&q=low&room=${room}&pid=bravo`);
  for (const [x, n] of [[page, 'Maximiliana Wave'], [b, 'Bartholomew Blue']]) { await x.waitForFunction(() => game.state === 'title' && game.net.status === 'open', { timeout: 120000 }); await x.evaluate((q) => { S.type(q); game.coop.rename(); }, n); }
  await page.waitForFunction(() => game.net.peers.size === 1, { timeout: 30000 }); await wait(700);
  if (wanted('pair-title')) await look(page, 'pair', 'pair-title', ['#title']);
  const robots = (x) => x.evaluate(() => { if (window.__r) return; let was = performance.now(); window.__r = setInterval(() => { const now = performance.now(), L = game.play; if (L.cur && L.cur.robot && (L.phase === 'run' || L.phase === 'count')) L.cur.robot((now - was) / 1000); was = now; }, 50); });
  let first = true; await b.setViewport({ width: SZ[SZ.length - 1][0], height: SZ[SZ.length - 1][1] });
  const phase = (x, q, ms) => x.waitForFunction((z) => game.play.phase === z && !game.play.busy, { timeout: ms }, q).then(() => 1, () => 0);
  for (const id of games) {
    await page.setViewport({ width: SZ[0][0], height: SZ[0][1] });
    if (first) await page.evaluate((x) => game.play.fromTitle(x), id); else await page.evaluate((x) => game.play.propose(x), id); first = false;
    if (!(await phase(page, 'count', 150000)) || !(await phase(b, 'count', 60000))) { console.log('did not start', id); continue; }
    await robots(page); await robots(b); await wait(1300);
    await look(page, 'pair', `pair-${id}-rules`, ['#hud'], { settle: 90, sizes: SZ.slice(0, 2) });
    await phase(page, 'run', 20000); await wait(5000);
    for (let i = 1; i <= 4; i++) { if (await page.evaluate(() => game.play.phase) !== 'run') break; await look(page, 'pair', `pair-${id}-${i}`, ['#hud'], { settle: 160 }); await b.screenshot({ path: `${out}/${id}-other-${i}.jpg`, type: 'jpeg', quality: 80 }); await wait(5000); }
    await phase(page, 'end', 200000); await page.waitForFunction(() => game.play.cardUp, { timeout: 30000 }).catch(() => 0); await wait(1200);
    await look(page, 'pair', `pair-${id}-card`, ['.play-end', '.play-key', '.play-esc']); await b.screenshot({ path: `${out}/${id}-other-card.jpg`, type: 'jpeg', quality: 80 });
  }
}
// The titles as they come: the chapter is really entered and played on (nobody touches a key), a picture is taken in the middle of it
if (what.includes('titles') || what.includes('titles2')) {
  // (for two: chapters II to VIII. They wake in the egg together before the first look, and the outing has a way in of its own. And a new room for every
  // pair of sizes: nobody is ever taken back to a chapter she has left behind)
  const q = arg('q', 'low'), two = what.includes('titles2'), ch = arg('ch', two ? '1,2,3,4,5,6,7' : '0,1,2,3,4,5,6,7,8').split(',').map(Number), P = [page];
  if (two) { const b2 = await launch(); P.push(await b2.newPage()); }
  const begin = async () => {
    const room = 'ttl' + Math.random().toString(36).slice(2, 8);
    for (const [i, p] of P.entries()) { await p.setViewport({ width: SIZES[i][0], height: SIZES[i][1] }); await boot(p, `/?nolock&mute&fresh&q=${q}&g=0.8${two ? `&room=${room}&pid=t${i}` : '&ch=' + ch[0]}`); }
    if (two) {
      for (const [i, p] of P.entries()) { await p.waitForFunction(() => game.state === 'title' && game.net.status === 'open', { timeout: 120000 }); await p.evaluate((n) => { S.type(n); game.coop.rename(); }, ['Maximiliana Wave', 'Bartholomew Blue'][i]); }
      for (const p of P) { await p.evaluate(() => { game.begins.given = null; document.getElementById('beginBtn').click(); }); await wait(500); await p.evaluate(() => document.getElementById('bgGo').click()); await p.waitForFunction(() => game.state === 'play' && game.chapter && !game.frozen, { timeout: 120000 }); }
    }
    await wait(5500);
  };
  if (!two) await begin();
  for (let s = 0; s < SIZES.length; s += P.length) for (const c of ch) {
    if (two && c === ch[0]) await begin();
    for (const [i, p] of P.entries()) { const z = SIZES[(s + i) % SIZES.length]; await p.setViewport({ width: z[0], height: z[1] }); }
    if (c === 8) for (const p of P) await p.evaluate(() => { game.today.outingDay = game.today.day; });
    // (a chapter that is on already is gone into afresh)
    const watch = P.map((p) => p.evaluate(() => { document.getElementById('card').classList.remove('show'); return S.title(); })); await page.evaluate((x) => game.goto(x), c);
    await Promise.all(P.map((p) => p.waitForFunction((x) => game.chapterIndex === x && !game.frozen && document.getElementById('card').classList.contains('show'), { timeout: 60000 }, c).catch(() => console.log('no title', c)))); await wait(arg('at', 1500) * 1);
    for (const [i, p] of P.entries()) { const z = SIZES[(s + i) % SIZES.length], size = `${z[0]}x${z[1]}`, name = `title-${c + 1}${two ? '-two' : ''}`, file = `${out}/${size}/${name}.jpg`; fs.mkdirSync(`${out}/${size}`, { recursive: true }); await p.screenshot({ path: file, type: 'jpeg', quality: 86 }); (pics[`titles-${size}`] ||= []).push([file, name, 0]); }
    for (const [i, w] of watch.entries()) { const z = SIZES[(s + i) % SIZES.length], size = `${z[0]}x${z[1]}`, r = await w; if (process.argv.includes('--tell')) console.log(size, 'chapter', c + 1, 'up', r.ms, 'ms,', r.n, 'looks, title', r.box, 'her', r.her); if (!r.n) all.push({ group: 'titles', name: `title-${c + 1}`, size, k: 'no title', t: 'was seen' }); for (const [k, t] of r.issues) all.push({ group: 'titles', name: `title-${c + 1}`, size, k, t }); }
    await wait(700);
  }
}
await sheets(br);
const by = {}; for (const q of all) (by[`${q.name}  ${q.k}: ${q.t}`] ||= []).push(q.size);
for (const k in by) console.log(`${k}   [${by[k].join(' ')}]`);
console.log(all.length ? `${Object.keys(by).length} THINGS WRONG` : 'ALL CLEAN'); for (const b of open_) await b.close().catch(() => 0); process.exit(all.length ? 1 : 0);
