// Pictures of the fossil teeth, the same lens before and after a change: on the beach, on the sea bed, on the
// field guide's plates, as the small icons, and a studio sheet of every kind from front, back and side.
//   node tools/turn.mjs node tools/shot.mjs --base http://localhost:5196 --url "/?ch=1&q=high&mute&tag=after" (add &part=sea for one part: beach, sea, guide) --w 1200 --h 800 --run tools/shots/teeth.js --out .shots/look/teeth
const QS = new URLSearchParams(location.search), tag = QS.get('tag') || 'x', part = QS.get('part') || 'beach,sea,guide';
const G = game, P = G.player, V = P.pos.constructor, A = G.album, R = {};
const KINDS = ['sand_tiger', 'lemon', 'bull', 'tiger', 'megalodon'];
const lens = (pos, look, fov = 26) => { G.rig.override = { pos, look, fov, follow: 1000, lambda: 1000 }; for (let i = 0; i < 14; i++) G.step(1 / 60); if (G.post.dof && G.post.dof.target) G.post.dof.target.copy(look); };
const save = (name, cv) => window.__save(`${tag}-${name}`, cv.toDataURL('image/jpeg', 0.93));
const img = (url) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = url; });

// ---------------------------------------------------------------- the beach
if (part.includes('beach')) {
  await H.spot('morningShells');
  G.sys.shells = 'land';
  for (let i = 0; i < 20; i++) G.step(1 / 30);
  const F = A.finds, x0 = P.pos.x - 0.2, z0 = P.pos.z - 1.3;
  // one of each kind in a row before her, the megalodon at the end
  KINDS.forEach((k, i) => {
    let t = F.teeth.find((x) => x.kind === k && !x.got && !x.staged);
    if (!t) { t = { kind: k, got: false }; F.teeth.push(t); }
    Object.assign(t, { staged: true, x: x0 + [-0.55, -0.32, -0.08, 0.17, 0.55][i], z: z0 + [0.06, -0.05, 0.05, -0.04, -0.1][i], yaw: [2.5, 3.7, 2.75, 1.2, 3.5][i], tilt: 0.04, roll: 0.03 });
  });
  F.build(); F.lay(G.debris.scale);
  F.group.visible = true;
  const bull = F.teeth.find((x) => x.kind === 'bull' && x.staged), meg = F.teeth.find((x) => x.kind === 'megalodon' && x.staged);
  lens(new V(bull.x + 0.3, bull.y + 0.22, bull.z + 0.5), new V(bull.x, bull.y, bull.z));
  await H.shot(`${tag}-beach-1-tooth`, 1200);
  lens(new V(x0 + 0.1, bull.y + 0.8, z0 + 1.4), new V(x0 + 0.08, bull.y, z0), 36);
  await H.shot(`${tag}-beach-2-row`, 1200);
  lens(new V(meg.x - 0.45, meg.y + 0.7, meg.z + 1.0), new V(meg.x - 0.12, meg.y, meg.z), 30);
  await H.shot(`${tag}-beach-3-megalodon`, 1200);
  // the older scatter's tooth on the sand
  const s = G.shells.items.filter((x) => x.kind === 'tooth' && x.land && !x.got).sort((a, b) => a.pos.distanceTo(P.pos) - b.pos.distanceTo(P.pos))[0];
  if (s) { P.placeAt(new V(s.pos.x + 1.5, s.pos.y, s.pos.z + 2.5), Math.PI, 'land'); lens(new V(s.pos.x + 0.16, s.pos.y + 0.12, s.pos.z + 0.3), s.pos.clone()); G.shells.setVisible(true, false); G.shells.update(G.time || 0, P); await H.shot(`${tag}-beach-4-scatter`, 1200); }
  G.rig.override = null;
}

// ---------------------------------------------------------------- the sea bed
if (part.includes('sea')) {
  await H.spot('reefFloor');
  G.sys.shells = 'sea';
  for (let i = 0; i < 10; i++) G.step(1 / 30);
  const sea = G.shells.items.filter((x) => x.kind === 'tooth' && !x.land && !x.got).sort((a, b) => b.pos.y - a.pos.y);
  const s = sea[0];
  R.seaTooth = [s.pos.x, s.pos.y, s.pos.z].map((v) => +v.toFixed(1));
  P.placeAt(new V(s.pos.x + 3, s.pos.y + 2.5, s.pos.z + 5), Math.PI, 'swim'); P.control = false;
  // two more moved beside it, so three kinds show in one frame
  sea.slice(1, 3).forEach((o, i) => o.pos.set(s.pos.x + (i ? 0.75 : -0.75), s.pos.y + (i ? 0.1 : -0.05), s.pos.z - 0.2));
  lens(new V(s.pos.x + 0.25, s.pos.y + 0.55, s.pos.z + 1.5), s.pos.clone(), 34);
  // (nobody is steering, so the game leaves them where they were: turn them by hand)
  const T0 = G.time || 0;
  G.shells.setVisible(false, true); G.shells.update(T0, P);
  await H.shot(`${tag}-sea-1`, 1200);
  G.shells.update(T0 + 1.2, P);
  lens(new V(s.pos.x - 0.1, s.pos.y + 1.1, s.pos.z + 0.9), s.pos.clone(), 34);
  G.shells.setVisible(false, true); G.shells.update(T0 + 1.2, P);
  await H.shot(`${tag}-sea-2`, 1200);
  G.rig.override = null;
}

// ---------------------------------------------------------------- the field guide
if (part.includes('guide')) {
  A.open();
  for (let i = 0; i < 200 && !A.studio; i++) await H.sleep(50);
  const S = A.studio, O3 = Object.getPrototypeOf(S.subject(['tooth', 'bull']).obj.constructor);
  const paper = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.fillStyle = '#e8e1d2'; x.fillRect(0, 0, w, h); return [c, x]; };
  // the plates, as the book takes them
  { const [c, x] = paper(1200, 800);
    for (let i = 0; i < 5; i++) { const s = S.subject(['tooth', KINDS[i]]), u = S.shoot(s.obj, { view: s.view, pad: s.pad, w: 600, h: 400 }), im = u && await img(u); if (im) x.drawImage(im, [0, 400, 800, 200, 600][i], i < 3 ? 0 : 400, i < 3 ? 400 : 400, i < 3 ? 267 : 267); }
    // (the megalodon once more, large)
    await save('guide-plates', c); }
  { const [c, x] = paper(1200, 800); const s = S.subject(['tooth', 'megalodon']), s2 = S.subject(['tooth', 'bull']);
    let im = await img(S.shoot(s.obj, { view: 'flat', pad: 1.1, w: 600, h: 800 })); if (im) x.drawImage(im, 0, 0);
    im = await img(S.shoot(s2.obj, { view: 'flat', pad: 1.1, w: 600, h: 800 })); if (im) x.drawImage(im, 600, 0);
    await save('guide-close', c); }
  // every kind from the front, the back and the side
  { const [c, x] = paper(1200, 720);
    for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) {
      const s = S.subject(['tooth', KINDS[i]]), h = new O3(), m = s.obj.clone(); h.add(m); h.rotation.z = [0, Math.PI, Math.PI / 2][j];
      const im = await img(S.shoot(h, { view: 'flat', pad: 1.2, w: 240, h: 240 })); if (im) x.drawImage(im, i * 240, j * 240);
    }
    await save('studio-sheet', c); }
  // the small pictures
  { const [c, x] = paper(1200, 400); x.fillStyle = '#12303c'; x.fillRect(0, 0, 600, 400);
    const ids = ['tooth_lemon', 'tooth_tiger', 'tooth_megalodon'];
    for (let i = 0; i < 3; i++) { const im = await img(`/assets/find/${ids[i]}.webp?${Date.now()}`); if (!im) continue; x.imageSmoothingQuality = 'high'; x.drawImage(im, 20 + i * 190, 40, 176, 176); x.drawImage(im, 60 + i * 190, 270, 64, 64); x.drawImage(im, 620 + i * 190, 40, 176, 176); x.drawImage(im, 660 + i * 190, 270, 64, 64); }
    await save('icons', c); }
}
return R;
