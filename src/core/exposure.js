// Camera exposure that adapts like an eye: the scene's average log luminance is
// metered on the GPU (center weighted, into a small mipmapped target), eased over
// time (fast toward brighter scenes, slower toward darker ones), and turned into an
// exposure that keeps that average near the level the world was lit for. It is
// clamped, so moonlit nights and the abyss stay dark instead of turning into day,
// and scaled by a per-zone compensation from the atmosphere. Applied to the HDR
// image before depth of field, bloom and tone mapping.
import * as THREE from 'three';
import { Pass } from 'postprocessing';

const VERT = /* glsl */ `out vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const METER = /* glsl */ `
  uniform sampler2D tInput;
  in vec2 vUv;
  layout(location = 0) out vec4 o;
  void main(){
    vec3 c = texture(tInput, vUv).rgb;
    // (one bad pixel must never poison the meter)
    // (by comparison, not by isnan(): Direct3D's compiler is allowed to assume that nothing is ever not a number, and strikes the question out)
    c = mix(vec3(0.2), c, greaterThanEqual(c, vec3(0.0)));
    float l = clamp(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-4, 24.0);
    float w = 1.0 + 2.0 * (1.0 - smoothstep(0.08, 0.55, length((vUv - 0.5) * vec2(1.4, 1.0))));
    o = vec4(log(l) * w, w, 0.0, 1.0);
  }
`;

const ADAPT = /* glsl */ `
  uniform sampler2D tLum; uniform sampler2D tPrev; uniform float uDt; uniform float uLod; uniform float uReset;
  layout(location = 0) out vec4 o;
  void main(){
    vec2 m = textureLod(tLum, vec2(0.5), uLod).rg;
    float L = exp(m.r / max(m.g, 1e-4));
    float prev = texture(tPrev, vec2(0.5)).r;
    // (a small change is followed like an eye; a jump of several stops, such as the lens breaking the surface
    // into daylight, is taken almost at once, or the first second is burnt out or black)
    // (slow on purpose: turning toward the sun or a patch of foam must not be seen as the picture breathing)
    float jump = smoothstep(8.0, 20.0, max(L, prev) / max(min(L, prev), 1e-5));
    float rate = mix(L > prev ? 0.45 : 0.35, 14.0, jump);
    float a = prev + (L - prev) * (1.0 - exp(-uDt * rate));
    if (uReset > 0.5 || !(prev > 0.0) || prev > 1e4) a = L;
    if (!(a > 0.0) || a > 1e4) a = 0.2;
    o = vec4(a, L, 0.0, 1.0);
  }
`;

const APPLY = /* glsl */ `
  uniform sampler2D tInput; uniform sampler2D tAdapted; uniform float uKey; uniform float uStrength; uniform float uMinE; uniform float uMaxE; uniform float uComp; uniform vec3 uWB; uniform float uMagenta; uniform float uGold; uniform float uBelt; uniform float uSoft; uniform float uDawn; uniform float uFlash;
  in vec2 vUv;
  layout(location = 0) out vec4 o;
  void main(){
    float La = texture(tAdapted, vec2(0.5)).r;
    // partial adaptation: bright scenes still read brighter than dark ones
    float e = clamp(pow(uKey / max(La, 1e-4), uStrength), uMinE, uMaxE) * uComp * (1.0 + uFlash);
    if (!(e > 0.0)) e = 1.0;
    vec4 c = texture(tInput, vUv);
    // every frame passes through here before the blurs (focus, bloom): keep it finite, so a
    // single NaN or infinite pixel can never be smeared into a black frame
    // white balance (see SkyFX.wb): the camera's, not the light's
    vec3 rgb = mix(vec3(0.0), c.rgb, greaterThanEqual(c.rgb, vec3(0.0)));
    rgb = clamp(rgb * e * uWB, 0.0, 380.0);
    // The sky model (three wavelengths) runs short of green in low light, so its warm tones come out rose and
    // its cool tones violet. Wherever green dips below both red and blue, lean it back: rose toward the orange
    // and gold of a real low sun, violet toward the blue of real shade and twilight. Nothing else is touched.
    {
      float rb = (rgb.r - rgb.b) / max(rgb.r + rgb.b, 1e-5);
      // (what is rose of its own, a pink shell for one, says so in its alpha and keeps its color: world/shells.js) [shells]
      float d = max(0.0, mix(min(rgb.r, rgb.b), 0.5 * (rgb.r + rgb.b), 0.35) - rgb.g) * uMagenta * smoothstep(0.3, 1.0, c.a);
      float warm = smoothstep(-0.12, 0.12, rb);
      // (before the sun is up the sky over the Gulf is rose above blue, and has nothing gold in it: leaned toward gold it went the color of cardboard)
      d *= 1.0 - 0.66 * uDawn * smoothstep(-0.5, 0.1, rb) * (1.0 - smoothstep(0.7, 2.4, dot(rgb, vec3(0.2126, 0.7152, 0.0722))));
      rgb.g += d * mix(0.8, 0.6, warm);
      rgb.b -= d * 0.9 * warm;
      rgb.r -= d * 0.7 * (1.0 - warm);
      // with the sun low, what is warm goes to gold (the blue in it is the model's, not the evening's);
      // what is cool (the sky overhead, the shade) is left alone
      // (at daybreak only close to the sun: overhead and over the Gulf the morning keeps its rose and its blue)
      float near = mix(1.0, smoothstep(0.5, 2.2, dot(rgb, vec3(0.2126, 0.7152, 0.0722))), uDawn * 0.85);
      rgb.b *= 1.0 - 0.34 * uGold * near * smoothstep(0.02, 0.3, rb);
      // (and the glare around a low sun, and its path on the water, is yellow-gold, never rose or blue-white)
      float lum = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
      float hot = uGold * smoothstep(1.2, 5.0, lum);
      rgb.b *= 1.0 - 0.3 * hot; rgb.g *= 1.0 - 0.06 * hot;
      // the low sun itself and its halo are the warmest thing in the frame
      float disc = uGold * smoothstep(3.0, 14.0, lum);
      rgb = mix(rgb, lum * vec3(1.22, 0.9, 0.46), disc * 0.75);
      rgb = max(rgb, 0.0);
    }
    // (opposite the coming sun the shadow of the earth stands on the Gulf: slate blue under the rose, never a stripe of paint)
    // (sheets of cloud before the sun went the orange of a traffic cone: the strongest colors of the dawn are held back, the soft ones kept)
    if (uDawn > 0.0) { float hi = max(rgb.r, max(rgb.g, rgb.b)), ch = (hi - min(rgb.r, min(rgb.g, rgb.b))) / max(hi, 1e-5); rgb = mix(rgb, vec3(dot(rgb, vec3(0.2126, 0.7152, 0.0722))) * vec3(1.12, 0.98, 0.98), uDawn * 0.32 * smoothstep(0.5, 0.92, ch)); }
    if (uBelt > 0.0) { float bl = dot(rgb, vec3(0.2126, 0.7152, 0.0722)); rgb = mix(rgb, mix(vec3(bl), rgb, 0.5) * vec3(1.04, 0.98, 1.02), uBelt * smoothstep(-0.05, -0.55, (rgb.r - rgb.b) / max(rgb.r + rgb.b, 1e-5))); }
    // a graduated filter for a low sun: the land needs the lens wide open, and the sky behind the dunes is a hundred times brighter.
    // What is brighter than the land is brought down by its own brightness, never by its color, so it glows and does not burn out.
    // (the disc itself stays far above everything)
    if (uSoft > 0.0) {
      float l = dot(rgb, vec3(0.2126, 0.7152, 0.0722)), x = l / 0.2;
      if (x > 1.0) {
        float k = mix(1.0, 0.92 * pow(x, -0.43) + 0.08 * smoothstep(3.0, 1.0, x) + smoothstep(60.0, 200.0, x) * 0.3, uSoft);
        rgb *= k; rgb = max(mix(vec3(l * k), rgb, 1.0 + 0.3 * uSoft * smoothstep(1.0, 5.0, x) * smoothstep(90.0, 40.0, x)), 0.0);
        // (at daybreak: rose and violet where the sky is dim, gold toward the sun)
        rgb *= mix(vec3(1.0), mix(vec3(0.96, 0.93, 1.18), vec3(1.06, 1.0, 0.78), smoothstep(2.0, 11.0, x)), uDawn * smoothstep(1.0, 2.0, x));
      }
    }
    o = vec4(rgb, 1.0);
  }
`;

export class ExposurePass extends Pass {
  constructor() {
    super('ExposurePass');
    this.needsSwap = true;
    this.lum = new THREE.WebGLRenderTarget(64, 64, {
      type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
    });
    const one = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.FloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.adapt = [one(), one()];
    this.cur = 0;
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.quad = new THREE.Mesh(tri);
    this.quad.frustumCulled = false;
    this.cam = new THREE.OrthographicCamera();
    const mk = (frag, uniforms) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false });
    this.meterMat = mk(METER, { tInput: { value: null } });
    this.adaptMat = mk(ADAPT, { tLum: { value: this.lum.texture }, tPrev: { value: null }, uDt: { value: 0 }, uLod: { value: 6 }, uReset: { value: 1 } });
    this.applyMat = mk(APPLY, {
      tInput: { value: null }, tAdapted: { value: null },
      uKey: { value: 0.3 }, uStrength: { value: 0.6 }, uMinE: { value: 0.55 }, uMaxE: { value: 1.6 }, uComp: { value: 1 }, uWB: { value: new THREE.Vector3(1, 1, 1) }, uMagenta: { value: 0 }, uGold: { value: 0 }, uSoft: { value: 0 }, uDawn: { value: 0 }, uBelt: { value: 0 }, uFlash: { value: 0 },
    });
    this.uniforms = this.applyMat.uniforms;
  }

  draw(renderer, mat, target) {
    this.quad.material = mat;
    renderer.setRenderTarget(target);
    renderer.render(this.quad, this.cam);
  }

  render(renderer, inputBuffer, outputBuffer, deltaTime = 0) {
    this.meterMat.uniforms.tInput.value = inputBuffer.texture;
    this.draw(renderer, this.meterMat, this.lum);
    const prev = this.adapt[this.cur], next = this.adapt[1 - this.cur];
    const au = this.adaptMat.uniforms;
    au.tPrev.value = prev.texture;
    au.uDt.value = Math.min(deltaTime, 0.1) * (this.quick || 1);
    this.draw(renderer, this.adaptMat, next);
    au.uReset.value = 0;
    this.cur = 1 - this.cur;
    this.applyMat.uniforms.tInput.value = inputBuffer.texture;
    this.applyMat.uniforms.tAdapted.value = next.texture;
    this.draw(renderer, this.applyMat, this.renderToScreen ? null : outputBuffer);
  }

  // jump straight to the current scene (after a teleport or chapter change)
  reset() { this.adaptMat.uniforms.uReset.value = 1; }

  // read back the adapted and current average luminance (debugging)
  read(renderer) {
    const px = new Float32Array(4);
    renderer.readRenderTargetPixels(this.adapt[this.cur], 0, 0, 1, 1, px);
    return { adapted: px[0], current: px[1] };
  }
}
