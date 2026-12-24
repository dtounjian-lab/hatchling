// Everything the graphics card has to do once per material, texture or shape, done behind a cover.
//
// A shader is built the first time something is drawn with it, a texture is sent the first time it is needed. Left
// to happen in play, each of those is a freeze: the first dive used to cost 0.7 s, the first step onto the sand 0.3.
import * as THREE from 'three';

const seen = new WeakSet();
const beat = () => new Promise((r) => { let d = false; const f = () => { if (!d) { d = true; r(); } }; requestAnimationFrame(f); setTimeout(f, 50); });

function texturesOf(root) {
  const set = new Set();
  const add = (v) => { if (v && v.isTexture && !v.isRenderTargetTexture && (v.image || v.source?.data)) set.add(v); };
  root.traverse((o) => {
    for (const m of [].concat(o.material || [])) {
      for (const k in m) add(m[k]);
      const u = m.uniforms; if (u) for (const k in u) { const v = u[k] && u[k].value; if (Array.isArray(v)) v.forEach(add); else add(v); }
    }
  });
  return set;
}

// Draw one frame with everything in `scene` shown (or only what has not been drawn before), whatever is hidden,
// behind the camera or switched off for now.
function drawAll(G, onlyNew) {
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
