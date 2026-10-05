// Sky radiance cube: what the water reflects from above and what Snell's window
// shows from below (mipmapped, so rough water gets blurrier reflections). Also
// prefiltered with PMREM into the scene environment for image-based ambient light:
// the sky above water, an underwater light field below. Re-rendered only when the
// sky has visibly changed.
import * as THREE from 'three';
import { U } from '../core/shared.js';
import { LAYER } from '../core/scenepass.js';

export class SkyCube {
  constructor(renderer, scene, skyMesh, size = 128) {
    this.renderer = renderer;
    this.scene = scene;
    this.sky = skyMesh;
    const opt = { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter };
    this.rt = new THREE.WebGLCubeRenderTarget(size, opt);
    this.cam = new THREE.CubeCamera(1, 4000, this.rt);
    this.cam.layers.set(LAYER.SKY);
    this.texture = this.rt.texture;
    this.maxLod = Math.log2(size);
    this.key = '';
    this.version = 0;
  }

  // Returns true when the cube was re-rendered this frame.
  update(camPos) {
    const sun = U.uSkySun.value, L = U.uSunDir.value;
    const key = [U.uDay.value * 300, U.uWarm.value * 200, sun.x * 200, sun.y * 200, sun.z * 200, L.x * 200, L.y * 200].map(Math.round).join(',');
    if (key === this.key) return false;
    this.key = key;
    const R = this.renderer, S = this.scene;
    const vis = this.sky.visible, bg = S.background, ac = R.autoClear;
    this.sky.visible = true;
    S.background = null;
    R.autoClear = true;
    this.cam.position.copy(camPos);
    this.cam.updateMatrixWorld(true);
    this.cam.update(R, S);
    R.autoClear = ac;
    this.sky.visible = vis;
    S.background = bg;
    this.version++;
    return true;
  }
}
