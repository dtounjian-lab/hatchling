// The main scene render, split so the water can see what lies beneath it:
//   1. the world (opaque + ground decals, plus the under-sea half of transparent
//      overlays when the camera is above water) renders into the composer buffer
//   2. color and depth are copied out, so the water can refract the seabed and
//      measure true water thickness for absorption (and trace reflections on High)
//   3. the water draws on top, then the rest of the transparent overlays
import * as THREE from 'three';
import { Pass } from 'postprocessing';
import { U, injectClip } from './shared.js';

export const LAYER = { WORLD: 0, WATER: 1, OVERLAY: 2, SKY: 3 };
const M_WORLD = 1 << LAYER.WORLD, M_WATER = 1 << LAYER.WATER, M_OVERLAY = 1 << LAYER.OVERLAY;

function addClip(mat) {
  if (mat.userData.clipReady || mat.userData.decal) return;
  mat.userData.clipReady = true;
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = function (sh, r) {
    if (prev) prev.call(this, sh, r);
    injectClip(sh);
  };
  mat.needsUpdate = true;
}

// Sort scene objects into render layers. Cheap enough to run every few frames so
// objects created later (chapter props) get classified too.
export function classifyLayers(scene, water) {
  scene.traverse((o) => {
    if (o.userData.layerDone) return;
    o.userData.layerDone = true;
    if (o.isLight) { o.layers.enableAll(); return; }
    if (!o.material) return;
    if (o === water) { o.layers.set(LAYER.WATER); return; }
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (mats.some((m) => m.transparent && !m.userData.decal)) {
      o.layers.set(LAYER.OVERLAY);
      for (const m of mats) addClip(m);
    }
  });
}

// Copy color and depth between two same-size render targets (identical formats).
export function blitTarget(renderer, src, dst) {
  const props = renderer.properties, gl = renderer.getContext();
  renderer.setRenderTarget(dst);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, props.get(src).__webglFramebuffer);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, props.get(dst).__webglFramebuffer);
  gl.blitFramebuffer(0, 0, src.width, src.height, 0, 0, dst.width, dst.height, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
  renderer.setRenderTarget(null);
}

export class ScenePass extends Pass {
  constructor(scene, camera) {
    super('ScenePass', scene, camera);
    this.needsSwap = false;
    this.needsDepthBlit = true;
    this.needsDepthTexture = true; // float depth on the composer buffers, matching ours for the blit
    this.opaque = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType, depthBuffer: true, generateMipmaps: false,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    });
    this.opaque.depthTexture = new THREE.DepthTexture(1, 1, THREE.FloatType);
    this.opaque.texture.name = 'Scene.Opaque';
    this.prepare = null; // (renderer) => void, runs before the world render (sims, shadow flags)
    this.beforeWorld = null; // (renderer) => void, right before the world render (shadow map flag)
    this.afterWorld = null; // (renderer, target) => void, runs after the copy
    this.ao = null; // AOPass: contact shadows on the world, applied before the water draws
  }

  setDepthTexture() { /* the composer's stable depth is not needed here */ }

  setSize(w, h) {
    this.opaque.setSize(w, h);
    if (this.ao) this.ao.setSize(w, h);
    U.uInvRes.value.set(1 / w, 1 / h);
  }

  render(renderer, inputBuffer, outputBuffer, deltaTime = 0) {
    const scene = this.scene, camera = this.camera;
    camera.updateMatrixWorld();
    U.uInvViewProj.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    if (this.prepare) this.prepare(renderer, deltaTime);
    const under = U.uCamUnder.value > 0.5;
    const mask = camera.layers.mask, bg = scene.background;
    // 1. the world (the background color clears the target)
    camera.layers.mask = under ? M_WORLD : M_WORLD | M_OVERLAY;
    U.uWaterSide.value = -1;
    if (this.beforeWorld) this.beforeWorld(renderer);
    renderer.setRenderTarget(inputBuffer);
    renderer.render(scene, camera);
    // 2. what the water sees
    blitTarget(renderer, inputBuffer, this.opaque);
    if (this.ao && this.ao.enabled) {
      // occlusion from the copied depth, multiplied onto both the frame and what the water refracts
      this.ao.render(renderer, this.opaque, camera, inputBuffer);
    }
    if (this.afterWorld) this.afterWorld(renderer, inputBuffer);
    // 3. water, then the overlays on top
    scene.background = null;
    renderer.setRenderTarget(inputBuffer);
    camera.layers.mask = M_WATER;
    renderer.render(scene, camera);
    camera.layers.mask = M_OVERLAY;
    U.uWaterSide.value = under ? 0 : 1;
    renderer.render(scene, camera);
    scene.background = bg;
    camera.layers.mask = mask;
    U.uWaterSide.value = 0;
  }
}
