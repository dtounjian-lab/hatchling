// Sky radiance cube: what the water reflects from above and what Snell's window
// shows from below (mipmapped, so rough water gets blurrier reflections), rendered
// from the scattering model in sky.js only when the sky has visibly changed. It is
// also prefiltered with PMREM into the scene environment for image-based ambient
// light: the sky above water, and an underwater light field below.
import * as THREE from 'three';
import { U } from '../core/shared.js';
import { LAYER } from '../core/scenepass.js';
import { SUN_E, MOON_E } from './sky.js';
import { smoothstep } from '../core/util.js';

export class SkyCube {
  constructor(renderer, scene, sky, fx = null, size = 128) {
    this.fx = fx; // SkyFX: when its sky is live, the cube comes from its baker (sky and clouds)
    this.real = false;
    this.renderer = renderer;
    this.scene = scene;
    this.sky = sky;
    const opt = { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter };
    this.rt = new THREE.WebGLCubeRenderTarget(size, opt);
    this.cam = new THREE.CubeCamera(1, 4000, this.rt);
    this.cam.layers.set(LAYER.SKY);
    for (const c of this.cam.children) c.layers.set(LAYER.SKY);
    this.ownLod = Math.log2(size);
    this.key = '';
    this.version = 0;
    // image-based light: the underwater light field gets its own cube, the same size as the
    // sky's so both prefilter to the same PMREM layout (no shader recompiles when diving)
    this.makeUnder(size);
    // (one prefilter per medium: a generator keeps blur planes sized for the last cube it allocated for, so sharing
    // one between the sky cube and the smaller underwater cube filtered each with the other's planes)
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmremUnder = new THREE.PMREMGenerator(renderer);
    this.envRT = null;
    this.envKey = '';
    this.envT = 0;
    this.under = null;
  }

  // (a new target rather than a resized one: a cube's faces do not hear of a resize, and the prefilter asks them)
  makeUnder(size) {
    if (this.rtUnder) this.rtUnder.dispose();
    this.rtUnder = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType });
    this.camUnder = new THREE.CubeCamera(1, 4000, this.rtUnder);
    for (const c of [this.camUnder, ...this.camUnder.children]) c.layers.set(LAYER.SKY);
  }

  get texture() { return this.real && this.fx.cubeTexture ? this.fx.cubeTexture : this.rt.texture; }
  get maxLod() { return this.real && this.fx.cubeTexture ? this.fx.cubeLod : this.ownLod; }

  // Refresh the scene environment (rate limited; immediately when crossing the surface).
  updateEnv(camPos, under, dt) {
    this.envT -= dt;
    const uc = U.uUnderColor.value;
    const key = under ? 'u' + [uc.r * 300, uc.g * 300, uc.b * 300, U.uSunColor.value.g * 50].map(Math.round).join(',') : 's' + this.version;
    if (key === this.envKey || (this.envT > 0 && under === this.under)) return;
    // (both light fields are baked at one size. Shaders are built for the size of the map they read, and when the two
    // differed every shader in the game was rebuilt the first time she dived: a freeze of 0.7 s)
    this.cubeSize = this.real && this.fx.cube ? this.fx.cube.size : this.rt.width;
    if (this.rtUnder.width !== this.cubeSize) this.makeUnder(this.cubeSize);
    this.envKey = key;
    this.envT = under || !this.real ? 0.3 : 0.9;
    this.under = under;
    let src = this.texture;
    if (under) {
      const cu = this.sky.cubeUniforms;
      cu.uUnderCol.value.copy(uc);
      // light pouring down through Snell's window
      cu.uUnderTop.value.copy(U.uSunColor.value).multiplyScalar(0.7).add(uc);
      this.render(camPos, 1, this.camUnder);
      src = this.rtUnder.texture;
    }
    // (the light field under the sea and the sky above it each keep their own prefiltered target: the two cubes
    // are different sizes, and filtering one into the other's target left the first second after surfacing lit
    // by a far too bright environment)
    const slot = under ? 'envUnder' : 'envSky';
    if (this[slot] && this[slot].userSize !== this.cubeSize) { this[slot].dispose(); this[slot] = null; }
    this[slot] = (under ? this.pmremUnder : this.pmrem).fromCubemap(src, this[slot] || null);
    this[slot].userSize = this.cubeSize;
    this.envRT = this[slot];
    this.scene.environment = this.envRT.texture;
  }

  // Once per rendered frame, before the world renders.
  update(camPos, atmos) {
    const sun = U.uSkySun.value;
    const cu = this.sky.cubeUniforms, du = this.sky.uniforms;
    cu.uSunE.value = sun.y > -0.3 ? SUN_E : 0;
    cu.uMoonE.value = MOON_E * atmos.moonVis;
    // the dome's sharp features follow the same sun and moon every frame
    du.uSunCol.value.copy(atmos.sunTrans);
    du.uSunVis.value = smoothstep(-0.025, 0.01, sun.y);
    // (under the real sky the moon and the stars are drawn by themselves, see skyfx.js)
    const own = this.fx && this.fx.ready && atmos.real ? 0 : 1;
    du.uMoonVis.value = atmos.moonVis * own;
    du.uStars.value = smoothstep(0.03, -0.14, sun.y) * own;
    const md = atmos.moonDir;
    cu.uMoonDir.value.copy(md); du.uMoonDir.value.copy(md);
    // the real sky: its own baker fills the cube, a face at a time
    this.real = !!(this.fx && this.fx.ready && atmos.real);
    if (this.real) {
      const round = this.fx.updateCube(camPos);
      du.uSkyCube.value = this.texture;
      if (round) this.version++;
      return round;
    }
    du.uSkyCube.value = this.rt.texture;
    const key = [sun.x * 400, sun.y * 600, sun.z * 400, atmos.moonVis * 50, md.x * 200, md.y * 300].map(Math.round).join(',');
    if (key === this.key) return false;
    this.key = key;
    this.render(camPos, 0, this.cam);
    this.version++;
    return true;
  }

  render(camPos, mode, cam) {
    const R = this.renderer, S = this.scene;
    const bg = S.background, ac = R.autoClear;
    this.sky.cubeUniforms.uMode.value = mode;
    S.background = null;
    R.autoClear = true;
    cam.position.copy(camPos);
    cam.updateMatrixWorld(true);
    cam.update(R, S);
    R.autoClear = ac;
    S.background = bg;
  }
}
