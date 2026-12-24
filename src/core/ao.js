// Ground-truth style ambient occlusion from the depth buffer, applied to the world
// before the water draws (so the sea surface is never darkened and the seabed keeps
// its contact shadows under refraction). Half resolution, depth-aware blur, then a
// multiply onto the lit scene. The radius follows the player's size, so a 5 cm
// hatchling gets pebble-scale contact shadows and an adult gets body-scale ones.
import * as THREE from 'three';

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const AO_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uDepth; uniform mat4 uProj; uniform mat4 uInvProj; uniform vec2 uRes;
  uniform float uRadius; uniform float uIntensity; uniform float uFar; uniform float uFrame;
  varying vec2 vUv;
  vec3 viewPos(vec2 uv){
    float d = textureLod(uDepth, uv, 0.0).r;
    vec4 p = uInvProj * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
    return p.xyz / p.w;
  }
  float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
  void main(){
    float d0 = textureLod(uDepth, vUv, 0.0).r;
    if (d0 >= 0.99999) { gl_FragColor = vec4(1.0, 0.0, 0.0, 1.0); return; }
    vec3 P = viewPos(vUv);
    // normal from the nearer depth neighbors on each axis (keeps edges clean)
    vec2 px = 1.0 / uRes;
    vec3 Pr = viewPos(vUv + vec2(px.x, 0.0)), Pl = viewPos(vUv - vec2(px.x, 0.0));
    vec3 Pu = viewPos(vUv + vec2(0.0, px.y)), Pd = viewPos(vUv - vec2(0.0, px.y));
    vec3 dx = abs(Pr.z - P.z) < abs(P.z - Pl.z) ? Pr - P : P - Pl;
    vec3 dy = abs(Pu.z - P.z) < abs(P.z - Pd.z) ? Pu - P : P - Pd;
    vec3 N = normalize(cross(dx, dy));
    float dist = -P.z;
    // radius in pixels; grows a little with distance so far ground still gets soft creases
    float rWorld = uRadius * (1.0 + dist * 0.12);
    float rPix = rWorld * uProj[1][1] * 0.5 * uRes.y / dist;
    if (rPix < 1.5) { gl_FragColor = vec4(1.0, dist, 0.0, 1.0); return; }
    rPix = min(rPix, uRes.y * 0.22);
    float rot = ign(gl_FragCoord.xy + uFrame * 5.588238) * 6.2831853;
    float occ = 0.0, wsum = 0.0;
    const int N_S = SAMPLES;
    for (int i = 0; i < N_S; i++) {
      float f = (float(i) + 0.5) / float(N_S);
      float a = rot + f * 6.2831853 * 3.0;
      float r = sqrt(f) * rPix;
      vec2 uv = vUv + vec2(cos(a), sin(a)) * r * px;
      if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) continue;
      vec3 S = viewPos(uv);
      vec3 v = S - P;
      float vv = dot(v, v);
      float vn = dot(v, N);
      // falls to zero at the radius; a small bias hides the faceting of reconstructed normals
      float fall = max(1.0 - vv / (rWorld * rWorld), 0.0);
      occ += max(vn - 0.02 * dist - 0.004, 0.0) / (sqrt(vv) + 1e-4) * fall * fall;
      wsum += 1.0;
    }
    float ao = 1.0 - clamp(occ / max(wsum, 1.0) * uIntensity, 0.0, 1.0);
    ao = mix(1.0, ao, smoothstep(uFar, uFar * 0.35, dist));
    gl_FragColor = vec4(ao, dist, 0.0, 1.0);
  }
`;

const BLUR_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uAO; uniform vec2 uDir;
  varying vec2 vUv;
  void main(){
    vec2 c = texture2D(uAO, vUv).rg;
    float sum = c.r * 0.26, w = 0.26;
    float sharp = 14.0 / max(c.g, 0.05);
    for (int i = 1; i <= 3; i++) {
      float k = i == 1 ? 0.2 : i == 2 ? 0.115 : 0.055;
      for (int s = -1; s <= 1; s += 2) {
        vec2 t = texture2D(uAO, vUv + uDir * float(i * s) * 1.4).rg;
        float ww = k * exp(-abs(t.g - c.g) * sharp);
        sum += t.r * ww; w += ww;
      }
    }
    gl_FragColor = vec4(sum / w, c.g, 0.0, 1.0);
  }
`;

const APPLY_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uAO; uniform vec3 uTint;
  varying vec2 vUv;
  void main(){
    float ao = texture2D(uAO, vUv).r;
    // multiply blend: occluded creases take on a little of the bounce color instead of going grey
    gl_FragColor = vec4(mix(uTint, vec3(1.0), ao), 1.0);
  }
`;

export class AOPass {
  constructor() {
    const opt = { type: THREE.HalfFloatType, format: THREE.RGFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.a = new THREE.WebGLRenderTarget(1, 1, opt);
    this.b = new THREE.WebGLRenderTarget(1, 1, opt);
    this.scale = 0.5;
    this.enabled = true;
    this.radius = 0.2;
    this.intensity = 1.6;
    this.frame = 0;
    this.aoMat = new THREE.ShaderMaterial({
      defines: { SAMPLES: 12 },
      uniforms: {
        uDepth: { value: null }, uProj: { value: new THREE.Matrix4() }, uInvProj: { value: new THREE.Matrix4() },
        uRes: { value: new THREE.Vector2(1, 1) }, uRadius: { value: 0.2 }, uIntensity: { value: 1.6 }, uFar: { value: 60 }, uFrame: { value: 0 },
      },
      vertexShader: VERT, fragmentShader: AO_FRAG, depthTest: false, depthWrite: false,
    });
    this.blurMat = new THREE.ShaderMaterial({
      uniforms: { uAO: { value: null }, uDir: { value: new THREE.Vector2() } },
      vertexShader: VERT, fragmentShader: BLUR_FRAG, depthTest: false, depthWrite: false,
    });
    this.applyMat = new THREE.ShaderMaterial({
      uniforms: { uAO: { value: null }, uTint: { value: new THREE.Color(0.02, 0.025, 0.035) } },
      vertexShader: VERT, fragmentShader: APPLY_FRAG, depthTest: false, depthWrite: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.aoMat);
    this.quad.frustumCulled = false;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }

  setTier(t) {
    this.enabled = !!t.ao;
    const s = t.ao || 12;
    if (this.aoMat.defines.SAMPLES !== s) { this.aoMat.defines.SAMPLES = s; this.aoMat.needsUpdate = true; }
    this.scale = t.aoScale || 0.5;
    if (this.w) this.setSize(this.w, this.h);
  }

  setSize(w, h) {
    this.w = w; this.h = h;
    const sw = Math.max(1, Math.round(w * this.scale)), sh = Math.max(1, Math.round(h * this.scale));
    this.a.setSize(sw, sh); this.b.setSize(sw, sh);
  }

  draw(renderer, mat, target) {
    this.quad.material = mat;
    renderer.setRenderTarget(target);
    renderer.render(this.quad, this.cam);
  }

  // Compute from the buffer's depth and multiply onto its color (and onto `also`, a
  // second target holding the same image).
  render(renderer, buffer, camera, also) {
    if (!this.enabled) return;
    const u = this.aoMat.uniforms;
    u.uDepth.value = buffer.depthTexture;
    u.uProj.value.copy(camera.projectionMatrix);
    u.uInvProj.value.copy(camera.projectionMatrixInverse);
    u.uRes.value.set(this.a.width, this.a.height);
    u.uRadius.value = this.radius;
    u.uIntensity.value = this.intensity;
    u.uFrame.value = this.frame = (this.frame + 1) % 64;
    const ac = renderer.autoClear;
    renderer.autoClear = false;
    this.draw(renderer, this.aoMat, this.a);
    this.blurMat.uniforms.uAO.value = this.a.texture;
    this.blurMat.uniforms.uDir.value.set(1 / this.a.width, 0);
    this.draw(renderer, this.blurMat, this.b);
    this.blurMat.uniforms.uAO.value = this.b.texture;
    this.blurMat.uniforms.uDir.value.set(0, 1 / this.a.height);
    this.draw(renderer, this.blurMat, this.a);
    this.applyMat.uniforms.uAO.value = this.a.texture;
    this.draw(renderer, this.applyMat, buffer);
    if (also) this.draw(renderer, this.applyMat, also);
    renderer.setRenderTarget(null);
    renderer.autoClear = ac;
  }
}
