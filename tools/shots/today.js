// A scripted solo run of Today, from the title screen: the card, the outing, all three missions of the
// day, the stamps, the end of the day, planting what was earned, back to the beach. Then, if the address
// names a second day (&then=YYYY-MM-DD), that day too; and at the end the page is loaded afresh in a
// frame (the same storage, a new page) to see that the stamps and the garden were kept.
//
//   node tools/shot.mjs --url "/?today=2026-12-23&then=2026-12-24&q=high" --run tools/shots/today.js --out .shots/today
//
// 23 and 24 December 2026 hold all six missions between them. Frames are saved with the day in their name.
// The turtle is carried close to each thing and swims the last stretch herself; holding E, ringing a
// jellyfish, taking a photograph and eating go through the game's own input and update.
const G = game, P = G.player, I = G.input, T = G.today, V = P.pos.constructor;
const q = new URLSearchParams(location.search);
const days = [q.get('today') || T.localDay].concat(q.get('then') ? [q.get('then')] : []);
const run = async (sec, dt = 0.05) => { for (let t = 0; t < sec; t += dt) { G.step(dt); await H.sleep(4); } };
const until = async (fn, sec = 12) => { for (let t = 0; t < sec && !fn(); t += 0.05) { G.step(0.05); await H.sleep(4); } return !!fn(); };
const real = async (fn, ms = 8000) => { const t0 = performance.now(); while (performance.now() - t0 < ms && !fn()) await H.sleep(50); return !!fn(); };
const put = (pos, yaw = Math.PI) => { P.placeAt(pos, yaw, 'swim'); P.vel.set(0, 0, 0); G.rig.override = null; G.rig.snap(P); };
const face = (to) => { const dx = to.x - P.pos.x, dy = to.y - P.pos.y, dz = to.z - P.pos.z; P.yaw = P.aimYaw = Math.atan2(dx, dz); P.pitch = P.aimPitch = Math.max(-1.2, Math.min(1.2, Math.atan2(dy, Math.hypot(dx, dz)))); };
const swimAt = async (to, ok, sec = 8) => { I.keys.add('KeyW'); for (let t = 0; t < sec && !ok(); t += 0.05) { const dx = to.x - P.pos.x, dy = to.y - P.pos.y, dz = to.z - P.pos.z; P.aimYaw = Math.atan2(dx, dz); P.aimPitch = Math.max(-1.2, Math.min(1.2, Math.atan2(dy, Math.hypot(dx, dz)))); G.step(0.05); await H.sleep(4); } I.keys.delete('KeyW'); return ok(); };
const log = [], shots = [];
const snap = async (name) => { await H.page(name); shots.push(name); };
// (a kept photograph is offered as a download: not from a test)
HTMLAnchorElement.prototype.click = function () {};
const mission = (id) => T.missions.find((m) => m.id === id);

const PLAY = {
  async run(m, tag) {
    const places = m.lay();
    for (let k = 0; k < places.length; k++) {
      const p = places[k], c = new V(p.x, p.y, p.z), bit = 1 << k;
      put(new V(p.x + Math.sin(p.yaw) * 9, p.y - 0.4, p.z + Math.cos(p.yaw) * 9)); face(c);
      await run(0.5);
      if (k === 1) await snap(`${tag}-run`);
      await swimAt(c, () => !!(m.state.a & bit), 9);
    }
    return m.count;
  },
  async ridley(m, tag) {
    const at = m.where();
    put(new V(at.x + 6, at.y + 1, at.z + 9)); face(at); await run(1.5);
    for (let k = 0; k < m.strands.length; k++) {
      const b = m.strands[k].bite;
      put(new V(b.x + (b.x - at.x) * 0.4, b.y + 0.7, b.z + (b.z - at.z) * 0.4)); face(at);
      await run(0.4);
      I.keys.add('KeyE');
      await run(1.2);
      if (k === 0) await snap(`${tag}-ridley`);
      await until(() => !!(m.state.s & (1 << k)), 4);
      I.keys.delete('KeyE');
      await run(0.4);
    }
    // the loop for joy, and her place in the line
    put(new V(at.x + 4, at.y + 0.5, at.z + 5)); face(at); await run(3.2);
    await snap(`${tag}-ridley-free`);
    return m.freed;
  },
  async tune(m, tag) {
    put(new V(-14, -29.5, -584), Math.PI * 0.72); await run(2.5);
    await until(() => !!m.mark(), 4);
    await snap(`${tag}-tune`);
    for (let k = 0; k < 4 && !m.done; k++) {
      const want = m.phrase[m.p];
      let e = null, bd = 1e9;
      for (const s of m.singers) { if (s.note !== want || !s.s.fresh || s.s.fade[s.i] < 0.6) continue; const o = s.i * 3, d = Math.hypot(s.s.pos[o] - P.pos.x, s.s.pos[o + 2] - P.pos.z); if (d < bd) { bd = d; e = s; } }
      if (!e) { await run(1); k--; continue; }
      const was = m.p;
      // (onto her, and hold there for the moment it takes the trench to notice)
      for (let i = 0; i < 40 && m.p === was && !m.done; i++) { const o = e.i * 3; P.pos.set(e.s.pos[o], e.s.pos[o + 1], e.s.pos[o + 2]); P.vel.set(0, 0, 0); G.step(1 / 30); await H.sleep(3); }
      // away from the river before anything else is brushed
      P.pos.y += 9; P.vel.set(0, 0, 0); G.rig.snap(P);
      await run(0.5);
      if (k === 1) { put(new V(P.pos.x, P.pos.y - 5, P.pos.z), Math.PI * 0.72); await run(0.6); await snap(`${tag}-tune-two`); P.pos.y += 5; }
    }
    return m.p;
  },
  async find(m, tag) {
    const W = G.wreck, s = m.place();
    put(W.toWorld(new V(-17, 8, -24)), 0); face(s.pos); await run(2);
    await snap(`${tag}-find-approach`);
    // into the room it lies in, a few strokes short of it, along the way the lights show
    const r = W.pathTo(P.pos, s.pos), path = r && r.path;
    let from = s.pos.clone().add(new V(0, 1.5, 5));
    if (path && path.length > 1) {
      // back along the way in, until it is five strokes off
      let left = 5.2;
      for (let k = path.length - 1; k > 0 && left > 0; k--) { const L = path[k].distanceTo(path[k - 1]); from = L > left ? path[k].clone().lerp(path[k - 1], left / L) : path[k - 1].clone(); left -= L; }
    }
    put(from); face(s.pos); await run(1.2);
    await snap(`${tag}-find`);
    await swimAt(new V(s.pos.x, s.pos.y + 0.5, s.pos.z), () => m.done, 8);
    if (!m.done) { put(new V(s.pos.x, s.pos.y + 0.8, s.pos.z)); await run(0.5); }
    await run(1);
    // out again, by the nearest way
    const e = W.nearestExit(P.pos);
    put(W.toWorld(new V(-17, 9, -24)), 0);
    void e;
    return m.done ? 1 : 0;
  },
  async portrait(m, tag) {
    m.seek(P);
    put(new V(m.near.x + 4, Math.min(-1.5, m.near.y + 1.5), m.near.z + 6)); face(m.near); await run(2.5);
    // the nearest one of them, as she is now
    const nearest = () => { let b = null, bd = 1e9; m.each(P.pos, 70, (x, y, z, sc = 1, asleep = false) => { if (asleep) return; const d = Math.hypot(x - P.pos.x, y - P.pos.y, z - P.pos.z); if (d < bd) { bd = d; b = new V(x, y, z); b.sc = sc; } }); return b; };
    let a = null;
    for (let i = 0; i < 12 && !(a = nearest()); i++) { m.seek(P); put(new V(m.near.x + 2, Math.min(-1.5, m.near.y + 1), m.near.z + 3)); await run(1); }
    if (!a) return 0;
    put(new V(a.x + 3, Math.min(-0.8, a.y + 0.8), a.z + 5)); face(a); await run(1.2);
    G.photo.enter();
    const Ph = G.photo;
    let ok = 0;
    for (let i = 0; i < 40 && ok < 2; i++) {
      a = nearest() || a;
      // the lens a few lengths off her, looking at her, zoomed until she fills the picture
      const dist = Math.max(1.6, (m.subject.r * (a.sc || 1)) * 5.5);
      Ph.pos.set(a.x + dist * 0.6, a.y + dist * 0.25, a.z + dist * 0.75);
      const dx = a.x - Ph.pos.x, dy = a.y - Ph.pos.y, dz = a.z - Ph.pos.z;
      Ph.yaw = Math.atan2(-dx, -dz); Ph.pitch = Math.atan2(dy, Math.hypot(dx, dz));
      Ph.fov = Math.max(14, 46 - i * 2);
      Ph.update(1 / 60); G.post.render(0);
      ok = m.framed(G.camera);
      await H.sleep(30);
    }
    await real(() => T.photoText && /fills/.test(T.photoText), 2500);
    await H.sleep(500);
    await snap(`${tag}-portrait`);
    I.pressed.add('Enter'); Ph.update(1 / 60); I.pressed.delete('Enter');
    await H.sleep(300);
    Ph.exit();
    await run(0.5);
    return m.done ? 1 : 0;
  },
  async breakfast(m, tag) {
    put(new V(10, -6, -150)); await run(2);
    let shot = false;
    for (let i = 0; i < 40 && !m.done; i++) {
      const it = G.food.nearestOfTypes(P.pos, m.diet(), 120);
      if (!it) { I.keys.add('KeyW'); await run(1.2); I.keys.delete('KeyW'); continue; }
      put(new V(it.pos.x, it.pos.y + 0.3, it.pos.z + 5)); face(it.pos); await run(0.4);
      if (!shot && m.eaten >= 1) { shot = true; await snap(`${tag}-breakfast`); }
      const n = m.eaten;
      await swimAt(it.pos, () => m.eaten > n || !it.alive, 5);
      await run(0.3);
    }
    return m.eaten;
  },
};

const out = { days: {} };
for (let d = 0; d < days.length; d++) {
  const day = days[d], tag = day.slice(5);
  T.forced = day; T.cardKey = ''; T.refreshCard();
  await real(() => G.state === 'title' && G.ui.fadeValue === 0, 15000);
  await H.sleep(d ? 1200 : 4600);
  await snap(`${tag}-title`);
  const rec = (out.days[day] = { card: T.card.innerText.replace(/\n+/g, ' | ') });
  // the button on the card
  T.goBtn.click();
  await real(() => G.state === 'play' && G.chapterIndex === 8 && T.missions.length === 3, 120000);
  rec.entered = G.chapterIndex === 8 && T.outingDay === day;
  rec.missions = T.missions.map((m) => m.id);
  await run(3); await H.sleep(4300); await run(0.6);
  await snap(`${tag}-hud`);
  rec.followers = G.followers.list.map((f) => f.name);
  rec.lines = T.missions.map((m) => m.line());
  for (const m of T.missions.slice()) {
    T.track = m.i; T.refreshList(); G.ui.setObjective(T.objective());
    const v = await PLAY[m.id](m, tag);
    await run(1.5);
    log.push(`${day} ${m.id}: ${v} done=${m.done}`);
  }
  rec.done = T.missions.map((m) => m.done);
  // three stamps: the end of the day
  await until(() => T.endOpen, 14);
  await H.sleep(900);
  rec.endCard = T.endOpen;
  rec.cuttings = G.garden.cuttings;
  await snap(`${tag}-stamp-card`);
  document.querySelector('.today-end [data-k=stay]').click();
  await run(0.5);
  rec.afterCard = { open: T.endOpen, paused: G.paused, state: G.state };
  // the garden: plant what the day earned
  const Gd = G.garden, S = Gd.site;
  put(new V(S.x + 2, S.y + 5, S.z + 15)); face(S); await run(2);
  await snap(`${tag}-garden-before`);
  let planted = 0;
  for (let i = 0; i < 16 && Gd.cuttings > 0; i++) {
    if (Gd.state.plots[i]) continue;
    const at = Gd.plots[i];
    put(new V(at.x + 0.6, at.y + 1.3, at.z + 1.6)); face(at); await run(0.5);
    if (Gd.near !== i) { log.push(`plot ${i}: near is ${Gd.near}, she is ${P.pos.distanceTo(at).toFixed(2)} away, ${P.mode}`); continue; }
    if (!planted) await snap(`${tag}-garden-plot`);
    I.pressed.add('KeyE'); G.step(1 / 60); I.pressed.delete('KeyE');
    await run(0.6);
    if (Gd.state.plots[i]) planted++;
  }
  rec.planted = planted;
  put(new V(S.x + 3, S.y + 4.5, S.z + 12)); face(S); await run(2.2);
  await snap(`${tag}-garden-planted`);
  // followers, close, with their names: she swims along over the garden and the lens looks across the line of them
  { put(new V(S.x + 12, S.y + 3.2, S.z + 10), Math.PI * 1.25);
    await until(() => G.followers.list.every((f) => f.a.pos.distanceTo(P.pos) < 7), 12);
    I.keys.add('KeyW'); await run(2.2); I.keys.delete('KeyW'); P.vel.multiplyScalar(0.15); await run(0.9);
    const F = G.followers.list, mid = new V(), fw = P.forward(new V()).setY(0).normalize(), side = new V(fw.z, 0, -fw.x);
    for (const f of F) mid.add(f.a.pos); mid.multiplyScalar(1 / F.length);
    G.rig.override = { pos: mid.clone().addScaledVector(side, 2.7).addScaledVector(fw, -1.3).add(new V(0, 0.6, 0)), look: mid.clone().addScaledVector(fw, 0.7), fov: 50, lambda: 60, follow: 60 };
    await run(0.35); await snap(`${tag}-followers`); G.rig.override = null; await run(0.3); }
  rec.total = T.store.total; rec.stamps = T.stampsOf(day);
  rec.life = { lives: localStorage.getItem('hatchling.lives'), lineage: localStorage.getItem('hatchling.lineage'), eaten: G.stats.eaten };
  // back to the beach (the button on the pause panel)
  G.pause(); await H.sleep(300);
  rec.pauseButton = !T.beachBtn.classList.contains('hidden');
  T.beachBtn.click();
  await real(() => G.state === 'title' && !T.leaving, 10000);
  await H.sleep(700);
  rec.back = { state: G.state, hud: document.getElementById('hud').classList.contains('hidden'), title: document.getElementById('title').classList.contains('show'), eatenAfter: G.stats.eaten, growth: P.growth, mode: P.mode };
}
await H.sleep(600);
await snap('title-after');
out.cardAfter = T.card.innerText.replace(/\n+/g, ' | ');

// a new page on the same storage: are the stamps and the garden still there?
const fr = document.createElement('iframe');
fr.style.cssText = 'position:fixed;left:0;top:0;width:480px;height:300px;opacity:0;pointer-events:none';
fr.src = `/?today=${days[days.length - 1]}&nolock&mute&q=low`;
document.body.appendChild(fr);
await real(() => fr.contentWindow && fr.contentWindow.game && fr.contentWindow.game.state === 'title' && fr.contentWindow.game.today, 120000);
await H.sleep(500);
{
  const g2 = fr.contentWindow.game, t2 = g2.today;
  out.reload = {
    state: g2.state, total: t2.store.total, days: days.map((d) => [d, t2.stampsOf(d)]),
    plots: g2.garden.local.plots.map((p) => (p ? p.k : -1)), planted: g2.garden.planted, cut: g2.garden.cuttings, earned: g2.garden.local.earned,
    card: t2.card.innerText.replace(/\n+/g, ' | '), errs: (fr.contentWindow.__errs || []).slice(0, 5),
  };
}
fr.remove();
out.log = log; out.shots = shots; out.errs = (window.__errs || []).slice(0, 12);
return out;
