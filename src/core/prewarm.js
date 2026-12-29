// Everything the graphics card has to do once per material, texture or shape, done behind a cover.
//
// A shader is built the first time something is drawn with it, a texture is sent the first time it is needed. Left
// to happen in play, each of those is a freeze: the first dive used to cost 0.7 s, the first step onto the sand 0.3.
import * as THREE from 'three';
import { classifyLayers } from './scenepass.js';

const seen = new WeakSet();
const beat = () => new Promise((r) => { let d = false; const f = () => { if (!d) { d = true; r(); } }; requestAnimationFrame(f); setTimeout(f, 50); });

function texturesOf(root) {
  const set = new Set();
  const add = (v) => { if (v && v.isTexture && !v.isRenderTargetTexture && (v.image || v.source?.data)) set.add(v); };
  root.traverse((o) => {
    for (const m of [].concat(o.material || [])) {
      for (const k in m) add(m[k]);
      // (and what we have put into a material ourselves: the pictures of the shells were only sent by the first draw)
      for (const u of [m.uniforms, m.userData && m.userData.uniforms]) if (u) for (const k in u) { const v = u[k] && u[k].value; if (Array.isArray(v)) v.forEach(add); else add(v); }
    }
  });
  return set;
}

// Draw one frame with everything in `scene` shown (or only what has not been drawn before), whatever is hidden,
// behind the camera or switched off for now.
function drawAll(G, onlyNew) {
  G.sunShadow.classify(G.scene); // (a school that has come since: without this its shadow was built in the middle of a race)
  const put = [];
  let any = false;
  G.scene.traverse((o) => {
    if (o.isLight) return;
    const drawable = o.isMesh || o.isPoints || o.isLine || o.isSprite;
    if (onlyNew && drawable && seen.has(o)) { return; }
    if (drawable) { any = true; seen.add(o); }
    const st = { o, visible: o.visible, culled: o.frustumCulled, count: o.isInstancedMesh ? o.count : -1, lod: o.isLOD ? o.autoUpdate : null };
    put.push(st);
    if (!onlyNew) o.visible = true;
    o.frustumCulled = false;
    if (o.isInstancedMesh && o.count === 0) o.count = 1;
    if (o.isLOD) o.autoUpdate = false;
  });
  if (onlyNew && any) {
    // (what is new, and whatever it hangs from)
    for (const { o } of put) { let p = o; if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite)) continue; while (p && p !== G.scene) { if (!p.visible) { put.push({ o: p, visible: false, culled: p.frustumCulled, count: -1, lod: null }); p.visible = true; } p = p.parent; } }
  }
  const want = G.sunShadow.wanted; G.sunShadow.wanted = true;
  try { if (!onlyNew || any) G.post.render(1 / 60); } finally {
    G.sunShadow.wanted = want;
    for (let i = put.length - 1; i >= 0; i--) { const s = put[i]; s.o.visible = s.visible; s.o.frustumCulled = s.culled; if (s.count >= 0) s.o.count = s.count; if (s.lod !== null) s.o.autoUpdate = s.lod; }
  }
}

// Build every shader the scene can need, at once and in parallel, for the target the scene is really drawn into.
// (Compiled for the screen, as three does by default, they come out as different programs and none is ever used.)
export async function build(G) {
  const R = G.renderer, prev = R.getRenderTarget(), mask = G.camera.layers.mask;
  G.camera.layers.enableAll();
  R.setRenderTarget(G.post.composer.inputBuffer);
  let p = null;
  try { p = R.compileAsync(G.scene, G.camera); } catch (e) { /* the draws below build them one by one */ }
  R.setRenderTarget(prev);
  G.camera.layers.mask = mask;
  try { await p; } catch (e) { /* as above */ }
}

// Only these things, all at once: for the first picture (built one after another, as a first draw does it, a small laptop stood at the
// loading screen for twelve of its seventeen seconds), and for each part of the sea as it arrives.
const asked = new WeakSet(), drawn = (o) => o.isMesh || o.isPoints || o.isLine || o.isSprite;
function compileThese(G, list) {
  if (!list.length) return Promise.resolve();
  const R = G.renderer, prev = R.getRenderTarget(), mask = G.camera.layers.mask, bag = { traverse: (f) => list.forEach(f), traverseVisible() {} };
  G.camera.layers.enableAll(); R.setRenderTarget(G.post.composer.inputBuffer);
  let p = null; try { p = R.compileAsync(bag, G.camera, G.scene); } catch (e) { /* the first draw builds them, one by one */ }
  R.setRenderTarget(prev); G.camera.layers.mask = mask;
  return Promise.resolve(p).catch(() => {});
}
export function buildNew(G, all = false) {
  const list = [], every = []; G.scene.traverse((o) => { if (!drawn(o)) return; every.push(o); if (!asked.has(o)) { asked.add(o); list.push(o); } });
  const built = compileThese(G, all ? every : list), held = []; // (all: since the first picture the light or the quality may have changed, and their shaders with it)
  // (nobody draws them before that: the picture of the title came upon one whose shader was the last in the row, and stood still for a second)
  for (const o of list) if (o.layers.mask) { held.push([o, o.layers.mask]); o.layers.mask = 0; }
  return Promise.race([built, new Promise((r) => setTimeout(r, 15000))]).then(() => {
    for (const [o, m] of held) if (!o.layers.mask) o.layers.mask = m;
    try { drawOnce(G, list); } catch (e) { /* the first full picture does it */ }
  });
}

// Something that joins while the title is up and the sea is still on its way (the teeth on the sand): seen from the moment its shaders are there.
// Drawn at once it stood last in a row of fifty, and the title with it for almost a second.
export function join(G, list) {
  if (G.warmed) return;
  classifyLayers(G.scene, G.water.mesh); G.sunShadow.classify(G.scene);
  list = list.filter((o) => drawn(o) && !asked.has(o)); const held = list.map((o) => { asked.add(o); const m = o.layers.mask; o.layers.mask = 0; return [o, m]; });
  Promise.race([compileThese(G, list), new Promise((r) => setTimeout(r, 15000))]).then(() => { for (const [o, m] of held) if (!o.layers.mask) o.layers.mask = m; });
}

// A shader that is built is still finished by the graphics card when something is drawn with it for the first time, and the pictures and shapes go
// over then too. All of it at once, in the first full picture behind the cover, was five to seven seconds of standing still, after a time in which
// the card had little to do while the sea arrived. So every part is drawn once as soon as it is there: into the buffer the next frame clears,
// never onto the screen. (By a layer of its own, so nothing else is drawn with it; the lights are in every layer)
const ONCE = 30;
function drawOnce(G, list) {
  const R = G.renderer, S = G.scene, C = G.camera; if (!list.length || G.warmed) return;
  const put = [], on = (o) => { if (!o.visible) { put.push(() => { o.visible = false; }); o.visible = true; } };
  for (const o of list) {
    let p = o; while (p && p !== S) { on(p); if (p.isLOD && p.autoUpdate) { const q = p; q.autoUpdate = false; put.push(() => { q.autoUpdate = true; }); } p = p.parent; }
    if (p !== S) continue; // (it has gone again)
    const c = o.frustumCulled, n = o.isInstancedMesh ? o.count : -1; o.frustumCulled = false; if (n === 0) o.count = 1; o.layers.enable(ONCE);
    put.push(() => { o.frustumCulled = c; if (n === 0) o.count = 0; o.layers.disable(ONCE); });
  }
  S.traverse((o) => { if (o.isLight) o.layers.enable(ONCE); });
  const mask = C.layers.mask, bg = S.background, prev = R.getRenderTarget(), shadow = R.shadowMap.needsUpdate;
  C.layers.set(ONCE); S.background = null; R.shadowMap.needsUpdate = false; R.setRenderTarget(G.post.composer.inputBuffer);
  try { R.render(S, C); } finally {
    R.setRenderTarget(prev); C.layers.mask = mask; S.background = bg; R.shadowMap.needsUpdate = shadow;
    for (let i = put.length - 1; i >= 0; i--) put[i]();
  }
}
export async function firstLook(G) {
  const cam = G.camera, R = G.renderer, list = [], jobs = [], F = new THREE.Frustum();
  G.renderPrepare(R, 1 / 60); // (the light of the surroundings first: it is part of every shader)
  G.scene.updateMatrixWorld(); cam.updateMatrixWorld(); F.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  G.scene.traverseVisible((o) => { if (drawn(o)) { let on = true; try { on = !o.frustumCulled || o.isSprite || F.intersectsObject(o); } catch (e) { /* taken along */ } if (on) { asked.add(o); list.push(o); } } });
  jobs.push(compileThese(G, list));
  // and what is laid over the picture: every pass, and the passes inside it
  const seenP = new Set(), T = G.post.composer.passes, last = T[T.length - 1], prev = R.getRenderTarget();
  const pass = (p, end) => {
    if (!p || typeof p !== 'object' || seenP.has(p) || seenP.size > 400) return; seenP.add(p);
    if (p.isMaterial || p.isTexture || p.isObject3D || p.isRenderTarget || p.isWebGLRenderer || ArrayBuffer.isView(p)) return;
    const mats = Object.values(p).filter((m) => m && m.isShaderMaterial);
    if (p.scene && p.scene !== G.scene && p.camera && p.fullscreenMaterial && p.enabled !== false) {
      const own = p.fullscreenMaterial; R.setRenderTarget(end ? null : G.post.composer.inputBuffer);
      for (const m of new Set([own, ...mats])) { try { p.fullscreenMaterial = m; jobs.push(R.compileAsync(p.scene, p.camera)); } catch (e) { /* later, then */ } }
      p.fullscreenMaterial = own;
    }
    if (p.enabled === false) return;
    for (const v of Object.values(p)) if (v && typeof v === 'object') { if (Array.isArray(v) || v instanceof Set || v instanceof Map) for (const q of v.values()) pass(q, false); else if (v.fullscreenMaterial || v.blendMode) pass(v, false); }
  };
  try { for (const p of T) pass(p, p === last); } catch (e) { console.warn('the passes will be built as they are drawn', e); }
  R.setRenderTarget(prev);
  await Promise.all(jobs.map((j) => Promise.resolve(j).catch(() => {})));
}

export async function sendTextures(G, root = G.scene) {
  let n = 0;
  for (const t of texturesOf(root)) { G.renderer.initTexture(t); if (++n % 12 === 0) await beat(); }
}

// The whole world, once, before the first chapter (and again after a change of quality).
export async function prewarm(G, progress = () => {}) {
  const cam = G.camera, P = G.player, pos = cam.position.clone(), quat = cam.quaternion.clone(), mode = P.mode, gl = G.renderer.getContext(), px = new Uint8Array(4);
  await sendTextures(G);
  progress(0.3);
  await build(G);
  progress(0.7);
  // where the lens will be: on the sand, over the sea, on the reef, in the trench, by the ship
  const views = [[0, 1.2, 40, 'land'], [0, 1.5, -200, 'swim'], [4, -5, -140, 'swim'], [-14, -31, -584, 'swim'], [20, -20, -640, 'swim']];
  for (let i = 0; i < views.length; i++) {
    const v = views[i];
    cam.position.set(v[0], v[1], v[2]); cam.rotation.set(0, 0, 0); cam.updateMatrixWorld();
    P.mode = v[3];
    G.updateWorld(1 / 60);
    drawAll(G, false);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    progress(0.7 + 0.3 * (i + 1) / views.length);
    await beat();
  }
  P.mode = mode;
  cam.position.copy(pos); cam.quaternion.copy(quat); cam.updateMatrixWorld();
}

// What a chapter has just brought with it.
export async function warmNew(G) {
  let any = false;
  G.scene.traverse((o) => { if ((o.isMesh || o.isPoints || o.isLine || o.isSprite) && !seen.has(o)) any = true; });
  if (!any) return;
  await build(G);
  drawAll(G, true);
}
