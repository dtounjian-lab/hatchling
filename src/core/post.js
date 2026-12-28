// Postprocessing: the multi-pass scene render (world, water, overlays), subtle depth
// of field, bloom, filmic tone mapping, per-zone color grade with an underwater
// wobble, grain and vignette.
import * as THREE from 'three';
import {
  EffectComposer, EffectPass, BloomEffect, DepthOfFieldEffect,
  VignetteEffect, ToneMappingEffect, ToneMappingMode, Effect,
  SMAAEffect, SMAAPreset, EdgeDetectionMode, EffectAttribute, BlendFunction,
} from 'postprocessing';
import { ScenePass } from './scenepass.js';
import { ShaftsPass } from './shafts.js';
import { ExposurePass } from './exposure.js';
import { AOPass } from './ao.js';

const GRADE_FRAG = /* glsl */ `
uniform float uSat; uniform float uCon; uniform vec3 uGain; uniform vec3 uLift; uniform float uWobble; uniform float uT; uniform float uGrain; uniform float uMoon; uniform vec4 uHush; uniform float uWide;
void mainUv(inout vec2 uv) {
  uv += vec2(sin(uv.y * 16.0 + uT * 1.3), cos(uv.x * 12.0 + uT * 1.1)) * 0.0011 * uWobble;
}
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 c = inputColor.rgb;
  c = c * uGain + uLift * (1.0 - c);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, uSat);
  // (after a loss the world steps back, and the sister she would go on as keeps her colors: flow/caught.js)
  if (uHush.w > 0.0) {
    float far = uHush.w * smoothstep(0.75, 2.4, length((uv - uHush.xy) * vec2(uWide, 1.0)) / uHush.z);
    c = mix(vec3(l), c, 1.0 - 0.26 * far) * (1.0 - 0.36 * far);
  }
  c = (c - 0.2) * uCon + 0.2;
  // moonlight as the eye remembers it: the shade goes deep blue, what the moon touches stays silver, and lamplight keeps its warmth
  if (uMoon > 0.0) {
    float cool = uMoon * (1.0 - smoothstep(0.12, 0.42, (c.r - c.b) / max(c.r + c.b, 1e-4)));
    c = mix(c, c * mix(vec3(0.42, 0.7, 1.3), vec3(0.93, 0.99, 1.06), smoothstep(0.015, 0.42, l)), cool);
    c += uMoon * vec3(0.0008, 0.0032, 0.0115) * smoothstep(0.07, 0.0, l); // (no night sky is black)
  }
  float n = fract(sin(dot(uv * 1000.0 + uT, vec2(12.9898, 78.233))) * 43758.5453);
  // (a camera pushed to see by moonlight shows its grain, most in the shadows)
  c += (n - 0.5) * 0.006 * (1.0 + uGrain * (1.0 - 0.6 * smoothstep(0.1, 0.6, l)));
  outputColor = vec4(max(c, 0.0), inputColor.a);
}
`;

// Keeps the frame finite: the sun's disc sits at the top of half float range and some
// drivers write infinity there, which bloom would smear across the screen.
// (the haze of the air is reckoned from the middle of the earth, and there a hand's width is less than a number can tell apart: water, sand or her
// own shell close to the lens falls into the same point as the lens and came out as black squares. There is no haze on the first step of air: so
// near everything stays as it was drawn. And SRC, not the usual blend: that one mixes what came in back in, by nothing, and nothing times a bad number is a
// bad number)
class ClampEffect extends Effect {
  constructor() {
    super('ClampEffect', 'void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) { vec3 s = texture2D(inputBuffer, uv).rgb, c = s; float z = -getViewZ(depth); if (z > 1.0) c = mix(s, inputColor.rgb, smoothstep(1.0, 2.0, z)); c = mix(vec3(0.0), c, greaterThanEqual(c, vec3(0.0))); outputColor = vec4(min(c, 380.0), inputColor.a); }', { attributes: EffectAttribute.DEPTH, blendFunction: BlendFunction.SRC });
  }
}

// Film curve that keeps hue. Per-channel curves (ACES, AgX) bend colors on their way to white: the bright blue sky
// near the sun went purple under one, sunset orange went salmon pink under the other. Here one curve is applied to a
// brightness norm and the color rides along with it; only the very brightest tones give up their color, as on film.
const FILM_FRAG = /* glsl */ `
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 c = max(inputColor.rgb, 0.0);
  float L = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float peak = max(c.r, max(c.g, c.b));
  float m = max(mix(L, peak, 0.7), 1e-5);
  float y = clamp((m * (2.51 * m + 0.03)) / (m * (2.43 * m + 0.59) + 0.14), 0.0, 1.0);
  vec3 o = c * (y / m);
  float w = smoothstep(0.6, 1.0, y);
  o = mix(o, vec3(y), w * w * 0.85);
  outputColor = vec4(min(o, 1.0), inputColor.a);
}
`;
class FilmEffect extends Effect {
  constructor() { super('FilmEffect', FILM_FRAG); }
}

class GradeEffect extends Effect {
  constructor() {
    super('GradeEffect', GRADE_FRAG, {
      uniforms: new Map([
        ['uSat', new THREE.Uniform(1)], ['uCon', new THREE.Uniform(1)],
        ['uGain', new THREE.Uniform(new THREE.Vector3(1, 1, 1))], ['uLift', new THREE.Uniform(new THREE.Vector3())],
        ['uWobble', new THREE.Uniform(0)], ['uT', new THREE.Uniform(0)], ['uGrain', new THREE.Uniform(0)], ['uMoon', new THREE.Uniform(0)],
        ['uHush', new THREE.Uniform(new THREE.Vector4(0.5, 0.6, 0.3, 0))], ['uWide', new THREE.Uniform(1.6)],
      ]),
    });
  }
}

const ONE3 = new THREE.Vector3(1, 1, 1);
export function createPost(renderer, scene, camera, skyfx) {
  const composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: 0 });
  const scenePass = new ScenePass(scene, camera);
  const ao = new AOPass();
  scenePass.ao = ao;
  composer.addPass(scenePass);
  // sky, haze and clouds over the finished scene (above water only): with live clouds, or,
  // on the Low tier, aerial perspective alone over the baked sky
  const skyPass = new EffectPass(camera, skyfx.clouds, skyfx.aerial, new ClampEffect());
  const aerialPass = new EffectPass(camera, skyfx.aerialOnly, new ClampEffect());
  composer.addPass(skyPass);
  composer.addPass(aerialPass);
  const shafts = new ShaftsPass();
  composer.addPass(shafts);
  const exposure = new ExposurePass();
  composer.addPass(exposure);
  const dof = new DepthOfFieldEffect(camera, { worldFocusDistance: 4, worldFocusRange: 30, bokehScale: 1.0, resolutionScale: 0.5 });
  dof.target = new THREE.Vector3();
  const bloom = new BloomEffect({ intensity: 1.05, luminanceThreshold: 0.72, luminanceSmoothing: 0.28, mipmapBlur: true, radius: 0.72 });
  const tone = new FilmEffect();
  const grade = new GradeEffect();
  const vignette = new VignetteEffect({ offset: 0.34, darkness: 0.42 });
  const dofPass = new EffectPass(camera, dof);
  composer.addPass(dofPass);
  const finalPass = new EffectPass(camera, bloom, tone, grade, vignette);
  composer.addPass(finalPass);
  // anti-aliasing on the finished (tone mapped) image, in its own pass
  const smaa = new SMAAEffect({ preset: SMAAPreset.HIGH, edgeDetectionMode: EdgeDetectionMode.COLOR });
  const smaaPass = new EffectPass(camera, smaa);
  composer.addPass(smaaPass);
  const G = grade.uniforms;
  return {
    composer, scenePass, shafts, exposure, dof, dofPass, bloom, grade, smaa, ao, skyPass, aerialPass,
    // which sky pass runs this frame
    setSky(above, live) { skyPass.enabled = above && live; aerialPass.enabled = above && !live; },
    setTier(t) {
      dofPass.enabled = t.dof;
      shafts.setTier(t);
      ao.setTier(t);
      smaa.applyPreset(t.id === 'high' ? SMAAPreset.HIGH : SMAAPreset.MEDIUM);
      smaaPass.enabled = !!t.smaa;
      smaaPass.renderToScreen = !!t.smaa;
      finalPass.renderToScreen = !t.smaa;
    },
    update(dt, time, g, focusPos, focusRange, bloomThreshold = 0.72, wb = null) {
      // (the lens has just crossed the sea surface: the grade and the meter of the other side do not ease across,
      // they cut, or the first second above water is burnt out and the first second below is black)
      if (g.cut) { g.cut--; dt = 1e3; exposure.reset(); }
      // (hours run by in seconds: meter and colors keep up with them, or the picture is still set for an hour ago. See flow/passage.js)
      exposure.quick = g.quick || 1; if (g.quick) dt *= g.quick;
      const wu = exposure.uniforms.uWB.value;
      if (wb) wu.lerp(wb, Math.min(1, dt * 4)); else wu.lerp(ONE3, Math.min(1, dt * 4));
      const mt = wb ? (g.meter ?? 0) : 0;
      exposure.uniforms.uStrength.value += (0.6 + 0.32 * mt - exposure.uniforms.uStrength.value) * Math.min(1, dt * 2);
      exposure.uniforms.uMinE.value += (0.55 - 0.25 * mt - exposure.uniforms.uMinE.value) * Math.min(1, dt * 2);
      const mg = exposure.uniforms.uMagenta; mg.value += ((wb ? 1 : 0) - mg.value) * Math.min(1, dt * 4);
      const gd = exposure.uniforms.uGold; gd.value += ((wb ? (g.gold ?? 0) : 0) - gd.value) * Math.min(1, dt * 3);
      exposure.uniforms.uFlash.value = g.flash || 0; // (lightning: its own soft swell, see florida.js. Never eased, or nothing is left of it)
      const sf = exposure.uniforms.uSoft; sf.value += ((wb ? (g.soft ?? 0) : 0) - sf.value) * Math.min(1, dt * 2);
      const dw = exposure.uniforms.uDawn; dw.value += ((wb ? (g.dawn ?? 0) : 0) - dw.value) * Math.min(1, dt * 2);
      const be = exposure.uniforms.uBelt; be.value += ((wb ? (g.belt ?? 0) : 0) - be.value) * Math.min(1, dt * 2);
      const lm = bloom.luminanceMaterial;
      lm.threshold += (bloomThreshold - lm.threshold) * Math.min(1, dt * 3);
      const hush = g.hush || 0; // (while she is gone the colors step back: flow/caught.js)
      { const h = g.hushAt; G.get('uHush').value.set(h ? h.x : 0.5, h ? h.y : 0.6, h ? h.r : 0.3, hush); G.get('uWide').value = camera.aspect; }
      G.get('uSat').value += (g.sat * (1 - 0.1 * hush) - G.get('uSat').value) * Math.min(1, dt * 2);
      G.get('uCon').value += (g.con - G.get('uCon').value) * Math.min(1, dt * 2);
      G.get('uGain').value.lerp(g.gain, Math.min(1, dt * 2));
      G.get('uLift').value.lerp(g.lift, Math.min(1, dt * 2));
      // (rises at once when the lens comes up through the surface, settles at its own pace)
      G.get('uWobble').value = g.wobble > G.get('uWobble').value && g.wobble > 1 ? g.wobble : G.get('uWobble').value + (g.wobble - G.get('uWobble').value) * Math.min(1, dt * 4);
      G.get('uGrain').value += ((g.grain || 0) - G.get('uGrain').value) * Math.min(1, dt * 2);
      G.get('uMoon').value += ((g.moon || 0) - G.get('uMoon').value) * Math.min(1, dt * 2);
      G.get('uT').value = time;
      // a little less bloom underwater, where the shafts already glow
      // (with the sun on the horizon or the moon up, less bloom: they should read as discs, not as lamps in fog)
      bloom.intensity += ((1.05 - 0.22 * g.wobble) * (1 - 0.55 * (g.discs ?? 0)) - bloom.intensity) * Math.min(1, dt * 2);
      const eu = exposure.uniforms.uComp;
      eu.value += ((g.exp ?? 1) - eu.value) * Math.min(1, dt * 1.5);
      dof.target.copy(focusPos);
      // world units: everything within this range of her stays sharp; only the far background softens
      dof.cocMaterial.worldFocusRange = focusRange;
    },
    render(dt) { composer.render(dt); },
    setSize(w, h) { composer.setSize(w, h); },
  };
}
