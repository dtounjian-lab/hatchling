// Sun (or moon) shadows from one tightly fitted shadow map that follows the player:
// an orthographic box around her, snapped to whole shadow texels in light space so
// the edges never crawl as she moves. Reef, rocks, props, boats, animals and turtles
// cast; everything lit receives. Grass, kelp, food and fish are left out as casters
// (thin, numerous and swaying, they cost a lot for little). The map renders once per
// frame, before the world pass. Underwater the shadows soften and fade with depth.
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../core/util.js';
import { groundHeight } from './terrain.js';

const NO_CAST = /^(terrain|f_|fish|kelp|dunegrass|seagrassDecor|seagrape|tooth|seaglass|amb_je|worm|netfloat)/;
// detailed branching coral and soft corals: High only (over a million triangles near the reef)
const HEAVY = /^(coral|anem|whip|tube|fan)/;

function keyOf(m) {
  if (m.userData && m.userData.shader) return m.userData.shader; // (its name, see patchMaterial)
  try { return m.customProgramCacheKey ? String(m.customProgramCacheKey()) : ''; } catch (e) { return ''; }
}

export class SunShadow {
  constructor(renderer, light) {
    this.renderer = renderer;
    this.light = light;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.enabled = false;
    const s = light.shadow;
    s.bias = -0.0005;
    s.normalBias = 0.035;
    s.radius = 2.5;
    s.camera.near = 0.5;
    s.camera.far = 260;
    this.size = 0;
    this.tmp = new THREE.Vector3();
    this.basis = new THREE.Matrix4();
    this.inv = new THREE.Matrix4();
  }

  // Flag casters and receivers (cheap; safe to call again for objects added later).
  classify(scene) {
    scene.traverse((o) => {
      if (o.userData.shadowDone || !o.isMesh || !o.material) return;
      o.userData.shadowDone = true;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      const lit = mats.every((m) => m.isMeshStandardMaterial && (!m.transparent || m.userData.solid));
      if (!lit) return;
      o.receiveShadow = true;
      const keys = mats.map(keyOf);
      o.userData.shadowCast = keys.some((k) => NO_CAST.test(k)) ? 0 : keys.some((k) => HEAVY.test(k)) ? 2 : 1;
      o.castShadow = o.userData.shadowCast === 1 || (o.userData.shadowCast === 2 && this.heavy);
    });
  }

  setTier(t, scene) {
    const size = t.shadow || 0;
    const heavy = t.id === 'high';
    if (heavy !== this.heavy) {
      this.heavy = heavy;
      scene.traverse((o) => { if (o.userData.shadowCast === 2) o.castShadow = heavy; });
    }
    if (size === this.size) return;
    const was = this.renderer.shadowMap.enabled;
    this.size = size;
    const s = this.light.shadow;
    this.renderer.shadowMap.enabled = size > 0;
    this.light.castShadow = size > 0;
    s.mapSize.set(size || 1, size || 1);
    if (s.map) { s.map.dispose(); s.map = null; }
    if (size) s.map = this.blank(size);
    // lit materials pick up (or drop) the shadow code
    if (was !== size > 0) scene.traverse((o) => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; });
  }

  // The picture of the shadows, still empty, as three makes it before the first one is drawn into it. It has to be there from the start: whatever was
  // drawn before that (all that is drawn once unseen before play) found nothing to read, and the graphics card threw the whole draw away
  blank(size) {
    const R = this.renderer, m = new THREE.WebGLRenderTarget(size, size), d = m.depthTexture = new THREE.DepthTexture(size, size, THREE.UnsignedIntType), was = R.getRenderTarget();
    d.name = 'sun.shadowMap'; d.format = THREE.DepthFormat; d.compareFunction = R.state.buffers.depth.getReversed() ? THREE.GreaterEqualCompare : THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter;
    R.setRenderTarget(m); R.clear(); R.setRenderTarget(was); return m;
  }

  // focus: point to center on; radius: half size of the box (m); lightDir: toward the light
  update(focus, radius, lightDir, under, depth) {
    if (!this.size) return;
    const L = this.light, s = L.shadow, cam = s.camera;
    // light-space basis (looking down the light), used to snap the center to texels
    const fwd = this.tmp.copy(lightDir).normalize();
    const up = Math.abs(fwd.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    this.basis.lookAt(fwd, new THREE.Vector3(0, 0, 0), up);
    this.inv.copy(this.basis).invert();
    const texel = (radius * 2) / this.size;
    // biases follow the texel size, so a 5 cm hatchling and a pebble keep their shadows
    s.normalBias = texel * 1.2;
    s.bias = -Math.min(0.0005, texel * 0.03);
    const c = focus.clone().applyMatrix4(this.inv);
    c.x = Math.round(c.x / texel) * texel;
    c.y = Math.round(c.y / texel) * texel;
    c.applyMatrix4(this.basis);
    L.target.position.copy(c);
    L.position.copy(c).addScaledVector(fwd, 130);
    L.target.updateMatrixWorld();
    L.updateMatrixWorld();
    cam.left = -radius; cam.right = radius; cam.top = radius; cam.bottom = -radius;
    cam.updateProjectionMatrix();
    // water scatters the light: softer, fainter shadows the deeper she goes
    // (and in the end there are none: from thirty meters over the bottom, or from sixty meters down, no turtle throws one. They lay down there as gray
    // wedges, cut off in a straight line where the box around her ends)
    const high = depth > 25 ? focus.y - groundHeight(focus.x, focus.z) : 0;
    s.intensity = under ? lerp(0.85, 0.25, smoothstep(2, 30, depth)) * (1 - Math.max(smoothstep(42, 62, depth), smoothstep(25, 42, depth) * smoothstep(12, 30, high))) : 1;
    s.radius = under ? lerp(3.5, 7, smoothstep(2, 20, depth)) : 2.5;
    // render it this frame, right before the world pass (see ScenePass.beforeWorld)
    // (also with the light on the horizon: a map left unrendered there was still read by every material, and the
    // stale one showed as a bright rectangle of sunlit seabed around her at sunrise, where the island's own long
    // shadow should lie)
    this.wanted = s.intensity > 0.02 && lightDir.y > -0.05;
  }
}
