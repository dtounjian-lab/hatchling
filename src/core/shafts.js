// Underwater light shafts by raymarched single scattering. Each view ray is marched
// through the water (at reduced resolution); at every step the sunlight arriving
// there is looked up in the caustics map at the point where it entered the surface,
// so the shafts are the caustic network extruded along the refracted sun direction.
// Light is attenuated per color channel on its way down and on its way back to the
// camera, and scattered with a Henyey-Greenstein phase function (bright toward the
// sun, faint across it). The result is added onto the scene.
import * as THREE from 'three';
import { Pass } from 'postprocessing';
import { U, GLSL_NOISE, CAUSTIC_DEPTH } from './shared.js';

const VERT = /* glsl */ `out vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const MARCH = (steps) => /* glsl */ `
  uniform sampler2D uDepth; uniform sampler2D uCaus; uniform mat4 uInvViewProj;
  uniform vec3 uT0; uniform float uL; uniform float uLod; uniform float uHasCaus;
  uniform vec3 uCamPos; uniform vec3 uSigma; uniform vec3 uColor; uniform float uSurfY; uniform float uMaxDist; uniform float uFrame; uniform float uTime;
  in vec2 vUv;
  layout(location = 0) out vec4 o;
  ${GLSL_NOISE}
  void main(){
    float d = texture(uDepth, vUv).r;
    vec4 w = uInvViewProj * vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
    vec3 wp = w.xyz / w.w;
    vec3 ro = uCamPos;
    vec3 rd = normalize(wp - ro);
    float tMax = min(distance(wp, ro), uMaxDist);
    if (rd.y > 0.0) tMax = min(tMax, max(uSurfY - ro.y, 0.0) / rd.y);
    float dt = tMax / ${steps}.0;
    // interleaved gradient noise, shifted every frame
    float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy + uFrame * vec2(5.588, 3.17), vec2(0.06711056, 0.00583715))));
    float cosT0 = max(-uT0.y, 0.2);
    vec3 acc = vec3(0.0);
    for (int i = 0; i < ${steps}; i++) {
      float t = (float(i) + jit) * dt;
      vec3 p = ro + rd * t;
      float depth = max(uSurfY - p.y, 0.0);
      vec2 s = p.xz - uT0.xz * (depth / cosT0);
      vec3 caus = vec3(1.0);
      if (uHasCaus > 0.5) caus = pow(textureLod(uCaus, s / uL, min(log2(1.0 + abs(depth - ${CAUSTIC_DEPTH.toFixed(1)}) * 0.7) + 1.2, uLod)).rgb, vec3(1.4));
      // broad patches of light and shade, like thin cloud over the sea
      float cloud = 0.45 + 0.9 * vnoise(s * 0.045 + vec2(uTime * 0.015, 0.0));
      acc += caus * cloud * exp(-uSigma * (depth / cosT0 + t));
    }
    acc *= dt;
    // Henyey-Greenstein, g = 0.6, plus a little isotropic scattering
    float c = dot(rd, -uT0);
    float g = 0.6;
    float hg = (1.0 - g * g) / (12.566 * pow(1.0 + g * g - 2.0 * g * c, 1.5));
    o = vec4(acc * uColor * (hg + 0.006), 1.0);
  }
`;

const COMPOSITE = /* glsl */ `
  uniform sampler2D uShafts; uniform vec2 uTexel;
  in vec2 vUv;
  layout(location = 0) out vec4 o;
  void main(){
    vec3 c = texture(uShafts, vUv).rgb * 0.4;
    c += texture(uShafts, vUv + uTexel * vec2(1.0, 0.5)).rgb * 0.15;
    c += texture(uShafts, vUv + uTexel * vec2(-1.0, -0.5)).rgb * 0.15;
    c += texture(uShafts, vUv + uTexel * vec2(0.5, -1.0)).rgb * 0.15;
    c += texture(uShafts, vUv + uTexel * vec2(-0.5, 1.0)).rgb * 0.15;
    o = vec4(c, 1.0);
  }
`;

export class ShaftsPass extends Pass {
  constructor() {
    super('ShaftsPass');
    this.needsSwap = false;
    this.needsDepthTexture = true;
    this.active = false;
    this.scale = 0.5;
    this.steps = 0;
    this.rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.quad = new THREE.Mesh(tri);
    this.quad.frustumCulled = false;
    this.cam = new THREE.OrthographicCamera();
    this.uniforms = {
      uDepth: { value: null }, uCaus: { value: null }, uInvViewProj: U.uInvViewProj,
      uT0: U.uCausticDir, uL: U.uCausticL, uLod: U.uCausticLod, uHasCaus: { value: 0 },
      uSigma: { value: new THREE.Vector3(0.12, 0.045, 0.04) }, uColor: { value: new THREE.Color() },
      uCamPos: { value: new THREE.Vector3() }, uSurfY: { value: 0 }, uMaxDist: { value: 60 }, uFrame: { value: 0 }, uTime: U.uTime,
    };
    this.compMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: COMPOSITE, depthTest: false, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation,
      uniforms: { uShafts: { value: this.rt.texture }, uTexel: { value: new THREE.Vector2() } },
    });
  }

  setDepthTexture(t) { this.uniforms.uDepth.value = t; }

  setTier(t) {
    this.scale = t.shafts;
    this.enabled = t.shafts > 0;
    if (this.steps !== t.shaftSteps && t.shaftSteps > 0) {
      this.steps = t.shaftSteps;
      if (this.marchMat) this.marchMat.dispose();
      this.marchMat = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: MARCH(this.steps), depthTest: false, depthWrite: false, uniforms: this.uniforms,
      });
    }
    if (this.w) this.setSize(this.w, this.h);
  }

  setSize(w, h) {
    this.w = w; this.h = h;
    const sw = Math.max(1, Math.round(w * this.scale)), sh = Math.max(1, Math.round(h * this.scale));
    this.rt.setSize(sw, sh);
    this.compMat.uniforms.uTexel.value.set(1 / sw, 1 / sh);
  }

  render(renderer, inputBuffer) {
    if (!this.active || !this.marchMat) return;
    this.uniforms.uFrame.value = (this.uniforms.uFrame.value + 1) % 64;
    this.quad.material = this.marchMat;
    renderer.setRenderTarget(this.rt);
    renderer.render(this.quad, this.cam);
    this.quad.material = this.compMat;
    renderer.setRenderTarget(inputBuffer);
    renderer.render(this.quad, this.cam);
  }
}
