// Caustics from the actual sea surface. A grid over one tile of the FFT ocean
// refracts sunlight through the surface normals onto a plane a few meters down
// (Evan Wallace's method: brightness = source area / landing area, so light
// gathers into the bright network where the waves focus it and leaves darker
// cells between). Red, green and blue refract with slightly different indices,
// so the lines carry thin color fringes. The tile repeats, so light that lands
// past an edge is folded back into the period, and the result is mipmapped so
// deeper (or shallower) surfaces can read a softer version.
import * as THREE from 'three';
import { CASCADE_L } from './ocean.js';
import { CAUSTIC_DEPTH } from '../core/shared.js';

const VERT = /* glsl */ `
  uniform sampler2D uS1; uniform sampler2D uS2; uniform float uHas2;
  uniform vec3 uSun; uniform float uEta; uniform float uDepth; uniform float uL; uniform float uMargin;
  out vec2 vOld; out vec2 vNew;
  void main(){
    vec2 p = position.xy;
    vec2 s = textureLod(uS1, p, 0.0).xy;
    if (uHas2 > 0.5) s += textureLod(uS2, p * 4.0, 1.5).xy * 0.7;
    vec3 N = normalize(vec3(-s.x, 1.0, -s.y));
    vec3 I = -uSun;
    vec3 T = refract(I, N, uEta);
    vec3 T0 = refract(I, vec3(0.0, 1.0, 0.0), uEta);
    vec2 off = (T.xz / max(-T.y, 0.05) - T0.xz / max(-T0.y, 0.05)) * uDepth;
    vOld = p * uL;
    vNew = vOld + off;
    vec2 c = (vNew + uMargin) / (uL + 2.0 * uMargin);
    gl_Position = vec4(c * 2.0 - 1.0, 0.0, 1.0);
  }
`;
const FRAG = /* glsl */ `
  uniform vec3 uMask;
  in vec2 vOld; in vec2 vNew;
  layout(location = 0) out vec4 o;
  void main(){
    vec2 ox = dFdx(vOld), oy = dFdy(vOld), nx = dFdx(vNew), ny = dFdy(vNew);
    float a0 = abs(ox.x * oy.y - ox.y * oy.x);
    float a1 = abs(nx.x * ny.y - nx.y * ny.x);
    // (a degenerate triangle has no area on either side: 0 / 0 must not reach the map)
    o = vec4(uMask * (a0 / max(a1, max(a0 * 0.025, 1e-9))), 1.0);
  }
`;
const FOLD = /* glsl */ `
  uniform sampler2D uBig; uniform float uL; uniform float uMargin; uniform float uRes;
  layout(location = 0) out vec4 o;
  void main(){
    vec2 x = (floor(gl_FragCoord.xy) + 0.5) / uRes * uL;
    vec3 sum = vec3(0.0);
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
      vec2 y = x + vec2(float(i), float(j)) * uL;
      if (y.x < -uMargin || y.y < -uMargin || y.x > uL + uMargin || y.y > uL + uMargin) continue;
      sum += texture(uBig, (y + uMargin) / (uL + 2.0 * uMargin)).rgb;
    }
    o = vec4(sum, 1.0);
  }
`;

export class Caustics {
  constructor() {
    this.cam = new THREE.OrthographicCamera();
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.foldMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false,
      vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: FOLD,
      uniforms: { uBig: { value: null }, uL: { value: 1 }, uMargin: { value: 0 }, uRes: { value: 1 } },
    });
    this.foldQuad = new THREE.Mesh(tri, this.foldMat);
    this.foldQuad.frustumCulled = false;
    this.L = CASCADE_L[1];
    this.mode = 0;
    this.frame = 0;
  }

  // tier.caustics: 0 = procedural (no map), 1 = mono map, 2 = map with dispersion
  configure(tier) {
    const key = `${tier.caustics}:${tier.causticRes}:${tier.causticGrid}`;
    if (key === this.key) return;
    this.key = key;
    this.dispose();
    this.mode = tier.caustics;
    if (!this.mode) return;
    const R = tier.causticRes, mT = R / 8;
    this.res = R;
    this.margin = (mT * this.L) / R;
    const bigRes = R + 2 * mT;
    this.big = new THREE.WebGLRenderTarget(bigRes, bigRes, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.target = new THREE.WebGLRenderTarget(R, R, {
      type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
    });
    this.texture = this.target.texture;
    this.maxLod = Math.log2(R);
    const G = tier.causticGrid;
    const geo = new THREE.PlaneGeometry(1, 1, G, G);
    geo.translate(0.5, 0.5, 0);
    const passes = this.mode === 2
      ? [[new THREE.Vector3(1, 0, 0), 1 / 1.325], [new THREE.Vector3(0, 1, 0), 1 / 1.3335], [new THREE.Vector3(0, 0, 1), 1 / 1.345]]
      : [[new THREE.Vector3(1, 1, 1), 1 / 1.3335]];
    this.meshes = passes.map(([mask, eta]) => {
      const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG,
        depthTest: false, depthWrite: false, side: THREE.DoubleSide,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation,
        uniforms: {
          uS1: { value: null }, uS2: { value: null }, uHas2: { value: 0 }, uSun: { value: new THREE.Vector3(0, 1, 0) },
          uEta: { value: eta }, uDepth: { value: CAUSTIC_DEPTH }, uL: { value: this.L }, uMargin: { value: this.margin }, uMask: { value: mask },
        },
      }));
      m.frustumCulled = false;
      return m;
    });
    this.scene = new THREE.Scene();
    for (const m of this.meshes) this.scene.add(m);
    this.geo = geo;
    Object.assign(this.foldMat.uniforms, { uL: { value: this.L }, uMargin: { value: this.margin }, uRes: { value: R } });
    this.foldMat.uniforms.uBig.value = this.big.texture;
  }

  // sun: direction toward the sun (unit). ocean: the FFT ocean (cascade 1 tiles L).
  update(renderer, ocean, sun, every = 1) {
    if (!this.mode || !ocean.C) return;
    if (this.frame++ % every) return;
    // the caustic tile follows FFT cascade 1 (Low runs a single cascade that is cascade 1)
    const i1 = ocean.Ls.indexOf(CASCADE_L[1]), i2 = ocean.Ls.indexOf(CASCADE_L[2]);
    if (i1 < 0) return;
    for (const m of this.meshes) {
      const u = m.material.uniforms;
      u.uS1.value = ocean.textures[i1];
      u.uS2.value = i2 >= 0 ? ocean.textures[i2] : ocean.textures[i1];
      u.uHas2.value = i2 >= 0 ? 1 : 0;
      u.uSun.value.copy(sun);
      if (u.uSun.value.y < 0.05) { u.uSun.value.y = 0.05; u.uSun.value.normalize(); }
    }
    const cc = renderer.getClearColor(this._c || (this._c = new THREE.Color())), ca = renderer.getClearAlpha(), ac = renderer.autoClear;
    renderer.setClearColor(0x000000, 0);
    renderer.autoClear = true;
    renderer.setRenderTarget(this.big);
    renderer.render(this.scene, this.cam);
    renderer.autoClear = false;
    renderer.setRenderTarget(this.target);
    renderer.render(this.foldQuad, this.cam);
    renderer.setClearColor(cc, ca);
    renderer.autoClear = ac;
  }

  dispose() {
    if (this.big) { this.big.dispose(); this.target.dispose(); this.big = this.target = null; }
    if (this.meshes) { for (const m of this.meshes) m.material.dispose(); this.geo.dispose(); this.meshes = null; }
    this.texture = null;
    this.mode = 0;
  }
}
