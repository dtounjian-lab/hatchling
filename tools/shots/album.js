// Field guide, photo scrapbook, hitchhikers: the scripted check ([album], tools/notes/album.md).
// One page, loaded at sea, silent:
//   node tools/shot.mjs --url "/?ch=3&q=high&mute" --run tools/shots/album.js --out .shots/album
// It meets animals on the reef, picks up teeth, takes photographs, tries every hitchhiker on the grown turtle and
// on the hatchling, then goes to the beach for a tooth and a shell, and looks through all four tabs of the book.
// Everything is earned the way a player earns it (near and in view, crawled over, Enter in photo mode); only the
// travelling is done by placing her. Returns the numbers; frames go to the --out folder.
const G = game, P = G.player, I = G.input, A = G.album;
const V = P.pos.constructor;
const T = await import('/src/world/terrain.js');
const R = { start: { ...A.guide.progress }, wearStart: A.currentAccessory() };
const said = [];
{ const t0 = G.ui.toast.bind(G.ui); G.ui.toast = (text, kind) => { said.push(text); t0(text, kind); }; }
// (photo mode also saves a PNG: a test run must not drop files into anybody's Downloads folder)
HTMLAnchorElement.prototype.click = function () {};
const run = async (sec) => { for (let t = 0; t < sec; t += 0.25) { G.step(0.25); await H.sleep(2); } };
const until = async (fn, sec = 6) => { for (let t = 0; t < sec && !fn(); t += 0.25) { G.step(0.25); await H.sleep(2); } return !!fn(); };
const calm = () => { if (G.chapter) { G.chapter.caughtLock = true; G.chapter.t = 0; if (G.chapter.ghost) G.chapter.ghost.state = 'done'; } P.entangled = null; P.invuln = 999; P.health = P.maxHealth; P.breath = 1; };
const grp = P.model.group;
// the lens somewhere around her, in her own frame
const look = async (name, off, at, fov = 30) => {
  const set = () => { grp.updateMatrixWorld(true); G.rig.override = { pos: grp.localToWorld(new V(...off)), look: grp.localToWorld(new V(...at)), fov, follow: 1000, lambda: 1000 }; };
  for (let i = 0; i < 14; i++) { set(); G.step(1 / 60); }
  G.post.dof.target.copy(grp.localToWorld(new V(...at)));
  await H.shot(name, 1280);
  G.rig.override = null;
};
const snap = async () => {
  // P, then Enter: the frame is saved, and kept in the scrapbook
  const n = A.scrap.items.length;
  G.photo.enter();
  G.photo.update(1 / 60);
  G.photo.save();
  for (let i = 0; i < 80 && A.scrap.items.length === n; i++) await H.sleep(50);
  G.photo.exit();
  return A.scrap.items.length - n;
};

// ---------------------------------------------------------------- 1. the reef: animals met, photographs kept
calm();
const spots = ['seaSchool', 'seaGrunts', 'seaBarracuda', 'seaStingray', 'seaMoray', 'seaManatee', 'seaDolphins'];
R.meet = [];
for (const s of spots) {
  if (!bench.SPOTS[s]) continue;
  const before = A.guide.progress.creatures;
  await H.spot(s); calm(); G.ui.showHUD(true);
  await run(2.5);
  if (s === 'seaSchool') await H.page('album-01-met-at-sea');
  const kept = await snap();
  R.meet.push({ spot: s, creatures: A.guide.progress.creatures - before, kept, caption: A.scrap.items[0] && A.scrap.items[0].caption });
}
R.creatures = Object.keys(A.guide.state.c);
R.firstRecord = A.guide.state.c[R.creatures[0]];

// ---------------------------------------------------------------- 2. the older teeth of the seabed count for the book too
P.control = true;
R.seaTeeth = 0;
for (const it of G.shells.items.filter((x) => x.kind === 'tooth' && !x.land && !x.got).slice(0, 3)) {
  P.placeAt(it.pos.clone(), Math.PI, 'swim'); G.rig.snap(P); calm();
  await run(0.75);
  if (it.got) R.seaTeeth++;
}
await run(1.5);
// three more photographs, to make ten
for (const s of ['reefFloor', 'reefArch', 'shallows']) { await H.spot(s); calm(); await run(0.5); await snap(); }
R.afterSea = { ...A.guide.progress };
R.unlocked = ['sprig', 'crab', 'barnacles', 'remora'].filter((id) => A.wear.unlocked(id));

// ---------------------------------------------------------------- 3. every hitchhiker, grown and newly hatched, in the water
const views = { sprig: [[-0.75, 1.0, -0.85], [0, 0.1, 0.05]], crab: [[-0.5, 0.75, -1.05], [0, 0.12, -0.3]], barnacles: [[0.75, 0.6, -0.95], [0.12, 0.1, -0.3]], remora: [[1.05, -0.7, 0.55], [0.05, -0.1, 0.02]] };
R.wear = {};
// (grown, but a hair short of full grown: at 1 the chapter would hand over to the gathering)
for (const [tag, growth] of [['adult', 0.97], ['hatchling', 0]]) {
  await H.spot('reefBelow'); calm(); G.ui.showHUD(false);
  for (const id of ['sprig', 'crab', 'barnacles', 'remora']) {
    const ok = A.setAccessory(id);
    P.growth = growth;
    await run(1.2);
    P.growth = growth;
    const h = P.model.accessory;
    R.wear[`${tag}-${id}`] = { ok, worn: A.currentAccessory(), visible: !!(h && h.node.visible), tris: h ? Math.round((h.mesh.geometry.index ? h.mesh.geometry.index.count : h.mesh.geometry.attributes.position.count) / 3) : 0 };
    await look(`album-wear-${tag}-${id}`, views[id][0], views[id][1], 32);
    // and as the game's own camera shows her
    if (id === 'crab') { for (let i = 0; i < 30; i++) G.step(1 / 60); await H.shot(`album-wear-${tag}-crab-as-played`, 1280); }
  }
}

// ---------------------------------------------------------------- 4. the beach: a tooth, a shell, the hatchling on the sand
await H.spot('beachDay'); calm(); G.ui.showHUD(true);
P.control = true;
await run(1);
await H.sleep(5200); // (the chapter's card is on real time: let it leave before the pictures)
// one life in three a piece of megalodon lies out toward an end of the beach. Not this one, perhaps: borrow the
// teeth of a life that has it, look at it, crawl over it, then put this life's own teeth back
{
  const F = A.finds, mine = F.lifeSeed();
  let seed = null;
  for (let k = 1; k < 60 && seed === null; k++) { F.scatter(k); if (F.teeth.some((t) => t.kind === 'megalodon')) seed = k; }
  if (seed !== null) {
    F.seed = mine; F.lay(G.debris.scale);
    const t = F.teeth.find((x) => x.kind === 'megalodon');
    P.placeAt(new V(t.x + 0.2, T.groundHeight(t.x + 0.2, t.z + 1.1) + 0.03, t.z + 1.1), Math.PI, 'land'); G.rig.snap(P); calm();
    await run(0.75);
    G.rig.override = { pos: new V(t.x + 0.5, t.y + 0.42, t.z + 0.8), look: new V(t.x, t.y, t.z), fov: 26, follow: 1000, lambda: 1000 };
    for (let i = 0; i < 12; i++) G.step(1 / 60);
    G.post.dof.target.set(t.x, t.y, t.z);
    await H.shot('album-04-megalodon-fragment-on-the-sand', 1280);
    G.rig.override = null;
    // and over it she goes
    const n0 = said.length;
    P.placeAt(new V(t.x, T.groundHeight(t.x, t.z + 0.9) + 0.03, t.z + 0.9), Math.PI, 'land'); G.rig.snap(P); calm();
    I.keys.add('KeyW');
    const ok = await until(() => t.got, 5);
    I.keys.delete('KeyW');
    await until(() => said.slice(n0).some((x) => /megalodon/i.test(x)), 8);
    R.megalodon = { collected: ok, inBook: A.guide.has('t', 'megalodon'), said: said.slice(n0).filter((x) => /megalodon/i.test(x)) };
  }
  R.megalodonSeedTried = seed;
  F.scatter(mine);
  await run(0.5);
}
R.teethOnBeach = A.finds.teeth.map((t) => t.kind);
R.megalodonThisLife = R.teethOnBeach.includes('megalodon');
const crawlOver = async (x, z, done) => {
  // set her down a little up the beach from it, facing the sea, and let her crawl
  const y = T.groundHeight(x, z + 0.9) + 0.03;
  P.placeAt(new V(x, y, z + 0.9), Math.PI, 'land'); G.rig.snap(P); calm();
  await run(0.5);
  I.keys.add('KeyW');
  const ok = await until(done, 5);
  I.keys.delete('KeyW');
  return ok;
};
// the tooth nearest the middle of the beach: a look at it lying there, then over it
{
  const t = A.finds.teeth.filter((x) => !x.got).sort((a, b) => Math.abs(a.x) - Math.abs(b.x))[0];
  const before = A.guide.progress.teeth, n0 = said.length;
  P.placeAt(new V(t.x + 0.25, T.groundHeight(t.x + 0.25, t.z + 0.75) + 0.03, t.z + 0.75), Math.PI, 'land'); G.rig.snap(P); calm();
  await run(0.75);
  G.rig.override = { pos: new V(t.x + 0.42, t.y + 0.3, t.z + 0.62), look: new V(t.x, t.y, t.z), fov: 26, follow: 1000, lambda: 1000 };
  for (let i = 0; i < 12; i++) G.step(1 / 60);
  G.post.dof.target.set(t.x, t.y, t.z);
  await H.shot('album-02-tooth-on-the-wrack-line', 1280);
  G.rig.override = null;
  const ok = await crawlOver(t.x, t.z, () => t.got);
  // (lines wait their turn: catch the frame where the tooth's own is on screen)
  await until(() => said.slice(n0).some((x) => /tooth\./.test(x)), 8);
  await run(0.25);
  await H.page('album-03-tooth-collected');
  await run(2.5);
  R.tooth = { kind: t.kind, collected: ok, teethBefore: before, teethAfter: A.guide.progress.teeth, said: said.slice(n0) };
}
// a whole shell from the scatter around her
{
  await run(0.5);
  const want = A.finds.near.filter((s) => !A.guide.has('s', s.id)).sort((a, b) => Math.hypot(a.x - P.pos.x, a.z - P.pos.z) - Math.hypot(b.x - P.pos.x, b.z - P.pos.z))[0];
  const before = A.guide.progress.shells, n0 = said.length;
  if (want) {
    const ok = await crawlOver(want.x, want.z, () => A.guide.has('s', want.id));
    await run(3);
    R.shell = { kind: want.id, collected: ok, said: said.slice(n0) };
  } else R.shell = { kind: null, collected: false, note: 'no whole shell was lying near her' };
  // and a scanned landmark shell, nosed
  const lm = (A.finds.landShells || []).filter((s) => !A.guide.has('s', s.id)).sort((a, b) => Math.hypot(a.x - P.pos.x, a.z - P.pos.z) - Math.hypot(b.x - P.pos.x, b.z - P.pos.z))[0];
  if (lm) {
    P.placeAt(new V(lm.x, T.groundHeight(lm.x, lm.z + lm.r + 0.5) + 0.03, lm.z + lm.r + 0.5), Math.PI, 'land'); G.rig.snap(P); calm();
    I.keys.add('KeyW');
    const ok = await until(() => A.guide.has('s', lm.id), 4);
    I.keys.delete('KeyW');
    R.landmarkShell = { kind: lm.id, collected: ok };
  }
  await run(1.2);
  R.shellsAfter = A.guide.progress.shells - before;
}
R.metSince = Object.keys(A.guide.state.c).filter((id) => !R.creatures.includes(id));
await snap();
// the hatchling on the sand with each rider (the remora has let go: it is a fish)
await H.spot('studio'); calm(); G.ui.showHUD(false);
const landViews = { sprig: [[-0.8, 0.85, -0.7], [0, 0.1, 0.05]], crab: [[-0.45, 0.6, -1.0], [0, 0.12, -0.28]], barnacles: [[0.7, 0.5, -0.9], [0.12, 0.1, -0.28]], remora: [[-1.2, 0.45, 0.3], [0, 0.06, 0]] };
for (const id of ['sprig', 'crab', 'barnacles', 'remora']) {
  A.setAccessory(id);
  P.growth = 0;
  await run(1.2);
  const h = P.model.accessory;
  R.wear[`hatchling-sand-${id}`] = { worn: A.currentAccessory(), visible: !!(h && h.node.visible) };
  await look(`album-wear-hatchling-sand-${id}`, landViews[id][0], landViews[id][1], 32);
}
A.setAccessory('crab');

// ---------------------------------------------------------------- 5. the book: G opens it, nothing pauses, every tab
G.ui.showHUD(true);
const key = (code) => window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
const t0 = G.time;
key('KeyG');
R.opened = A.isOpen;
const settle = async () => { for (let i = 0; i < 240 && (A.queue.length || i < 8); i++) { G.step(1 / 30); await H.sleep(40); } await H.sleep(350); };
await settle();
R.timeRanWhileOpen = +(G.time - t0).toFixed(2);
R.paused = G.paused;
const first = document.querySelector('#album .plate.met');
if (first) first.click();
await settle();
await H.page('album-10-book-creatures');
key('Tab'); await settle();
R.tabAfterTab = A.tab;
{ const tooth = [...document.querySelectorAll('#album .plate.met')].pop(); if (tooth) tooth.click(); await settle(); }
document.querySelector('#album .album-list').scrollTop = 9999;
await H.sleep(200);
await H.page('album-11-book-shells-and-teeth');
A.show('scrapbook'); await settle();
R.prints = document.querySelectorAll('#album .print').length;
await H.page('album-12-book-scrapbook');
{ const p = document.querySelector('#album .print'); if (p) p.click(); await settle(); R.enlarged = !!document.querySelector('#album .album-light .print.big'); await H.page('album-13-book-scrapbook-enlarged'); }
R.saveLinks = document.querySelectorAll('#album .print-links a[download]').length;
// remove the oldest print (two clicks: the second confirms)
{
  key('Escape'); await settle();
  R.stillOpenAfterEscInLightbox = A.isOpen;
  const before = A.scrap.items.length, btn = [...document.querySelectorAll('#album .print [data-remove]')].pop();
  btn.click();
  R.askedTwice = A.scrap.items.length === before;
  [...document.querySelectorAll('#album .print [data-remove]')].pop().click();
  await settle();
  R.removed = before - A.scrap.items.length;
}
A.show('hitch'); await settle();
await H.page('album-14-book-hitchhikers');
key('Escape');
R.closedByEsc = !A.isOpen;
key('KeyG'); await H.sleep(100); key('KeyG');
R.closedByG = !A.isOpen;

// ---------------------------------------------------------------- 6. what is kept, and what co-op is handed
const ex = A.exportState();
R.exported = { bytes: JSON.stringify(ex).length, creatures: Object.keys(ex.c).length, shells: Object.keys(ex.s).length, teeth: Object.keys(ex.t).length, photos: ex.photos };
R.mergedNew = A.merge({ v: 1, c: { manta: { t: 1, z: 'The Open Gulf', g: 'an adult', k: '9:00 am' }, not_an_animal: { t: 1 } }, s: { junonia: { t: 5, z: '<b>x</b>'.repeat(30) } }, t: {}, junk: [1, 2, 3] });
R.mergedAgain = A.merge({ c: { manta: { t: 1 } } });
R.mantaFromPartner = !!(A.guide.state.c.manta && A.guide.state.c.manta.p);
R.stored = (() => { const o = JSON.parse(localStorage.getItem('hatchling.guide')); return { creatures: Object.keys(o.c).length, shells: Object.keys(o.s).length, teeth: Object.keys(o.t).length, photos: o.photos, wear: localStorage.getItem('hatchling.wear') }; })();
R.printsInIndexedDB = await new Promise((res) => { const q = indexedDB.open('hatchling.scrapbook'); q.onerror = () => res(-1); q.onsuccess = () => { const c = q.result.transaction('prints').objectStore('prints').count(); c.onsuccess = () => res(c.result); c.onerror = () => res(-1); }; });
R.printsInBook = A.scrap.items.length;
R.final = { ...A.guide.progress };
R.broken = !!A.broken;
R.said = said;
R.errs = (window.__errs || []).slice(0, 12);
return R;
