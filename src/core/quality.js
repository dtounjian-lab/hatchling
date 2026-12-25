// Graphics quality tiers. "Auto" picks one before the world is built and only ever changes it behind the fade
// between two chapters. The choice from the menu persists in localStorage.

export const TIERS = {
  high: {
    id: 'high', label: 'High',
    cascades: 3, fftN: 128, ssr: true, shadow: 2048, shafts: 0.5, shaftSteps: 28,
    caustics: 2, causticRes: 512, causticGrid: 224, dof: true, smaa: true, maxPR: 1.5, detail: true, ao: 14, aoScale: 0.5, sandRes: 2048, sandPatch: 256, trackRes: 4096, aniso: 16,
    // (cloudRes: the live clouds are marched at this fraction of the frame every frame, with no upscaling over time.
    // The library's default fills a sixteenth of the pixels a frame and leans on history, which a moving camera
    // rejects: it showed as a stipple over every cloud whenever she moved, and cost a little more)
    clouds: 'high', cloudRes: 0.5, cloudShafts: false, cloudCascades: 3, cubeSize: 256, cubeEvery: 2, cubeClouds: 'low',
  },
  medium: {
    id: 'medium', label: 'Medium',
    cascades: 2, fftN: 128, ssr: false, shadow: 1024, shafts: 0.34, shaftSteps: 16,
    caustics: 1, causticRes: 384, causticGrid: 160, dof: true, smaa: true, maxPR: 1.25, detail: true, ao: 8, aoScale: 0.5, sandRes: 1024, sandPatch: 200, trackRes: 2048, aniso: 8,
    clouds: 'medium', cloudRes: 0.5, cloudShafts: false, cloudCascades: 2, cubeSize: 128, cubeEvery: 5, cubeClouds: 'low',
  },
  low: {
    id: 'low', label: 'Low',
    cascades: 1, fftN: 64, ssr: false, shadow: 0, shafts: 0, shaftSteps: 0,
    caustics: 0, causticRes: 0, causticGrid: 0, dof: false, smaa: false, maxPR: 1.0, detail: false, ao: 0, aoScale: 0.5, sandRes: 512, sandPatch: 0, trackRes: 1024, aniso: 4,
    clouds: null, cubeSize: 512, cubeEvery: 8, cubeClouds: 'low',
  },
};
const ORDER = ['low', 'medium', 'high'];
const KEY = 'hatchling.quality', LEARNED = 'hatchling.autoTier', SCALED = 'hatchling.autoScale';
// On a computer that cannot hold its tier the picture is drawn a little smaller and stretched, a step at a time. That costs nothing to
// change (no shader is built again), so it can be done in any fade.
export const SCALES = [1, 0.8, 0.65, 0.52];

// What the graphics chip can be expected to hold, from its name alone.
function guess(gl) {
  let name = '';
  try {
    const e = gl.getExtension('WEBGL_debug_renderer_info');
    name = String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
  } catch (e) { /* the browser keeps it to itself */ }
  const touch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches && !window.matchMedia('(pointer: fine)').matches;
  // (no graphics chip at all: the browser draws with the processor. It wants the smallest picture there is, and to be told: see main.js)
  if (/swiftshader|llvmpipe|software|basic render/i.test(name)) return { name, tier: 'low', sure: false, soft: true };
  if (touch || /adreno|mali|powervr|apple a\d/i.test(name)) return { name, tier: 'low', sure: false };
  if (/apple m\d+ (pro|max|ultra)|apple m[3-9]\b|apple m\d\d|rtx|radeon rx [5-9]|radeon pro|geforce gtx 1[06-9][6-9]0|arc\b.*\b[ab][57]/i.test(name)) return { name, tier: 'high', sure: true };
  if (/apple m[12]\b|apple gpu/i.test(name)) return { name, tier: 'high', sure: false };
  // the chips built into laptops. "AMD Radeon(TM) Graphics" says nothing but that it is one of them
  if (/iris.*xe|\barc\b|radeon (6[6-9]0m|7[4-9]0m|8[4-9]0m)|geforce (gtx 9|gtx 10[35]|mx)/i.test(name)) return { name, tier: 'medium', sure: false };
  if (/intel|uhd|hd graphics|iris|vega|radeon\(tm\) graphics|radeon graphics|radeon r\d|geforce [4-9]\d\dm/i.test(name)) return { name, tier: 'low', sure: false };
  return { name, tier: 'high', sure: false };
}

// How fast it really is: a small picture of nothing but sums, drawn a few times and waited for. Returns the milliseconds one takes, or 0
// if it could not be told. A name can lie, be hidden by the browser, or be new. (An M5 Max takes 0.19. Worked out from what the chips
// are good for, never measured on one: a small Intel UHD about 3.5, Iris Xe about 0.9, a GTX 1650 about 0.6)
const PROBE_MED = 0.5, PROBE_LOW = 1.7; // slower than this per picture: Medium; slower than this: Low
function probe(gl) {
  const made = [];
  try {
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); made.push(() => gl.deleteShader(s)); return s; };
    const p = gl.createProgram(); made.push(() => gl.deleteProgram(p));
    gl.attachShader(p, sh(gl.VERTEX_SHADER, '#version 300 es\nvoid main(){ vec2 q = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(q * 2.0 - 1.0, 0.0, 1.0); }'));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, '#version 300 es\nprecision highp float; out vec4 o; void main(){ vec3 a = vec3(gl_FragCoord.xy * 0.013, 0.7); for (int i = 0; i < 90; i++) { a = fract(a * vec3(1.31, 1.17, 1.23) + a.yzx * 0.37 + 0.11); a += dot(a, a.zxy) * 0.21; } o = vec4(a, 1.0); }'));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return 0;
    const N = 1024, tex = gl.createTexture(), fb = gl.createFramebuffer(), vao = gl.createVertexArray(), px = new Uint8Array(4);
    made.push(() => { gl.deleteTexture(tex); gl.deleteFramebuffer(fb); gl.deleteVertexArray(vao); });
    gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, N, N);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindVertexArray(vao); gl.useProgram(p); gl.viewport(0, 0, N, N); gl.disable(gl.DEPTH_TEST); gl.disable(gl.SCISSOR_TEST);
    // (each layer added to the last: a chip that sees it will be painted over leaves it out, and then every chip looks fast)
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    const run = (n) => { const t = performance.now(); for (let i = 0; i < n; i++) gl.drawArrays(gl.TRIANGLES, 0, 3); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return performance.now() - t; };
    // (the first ones wake the chip up and finish the shader)
    run(2);
    let n = 4, ms = run(n);
    while (ms < 14 && n < 256) { n *= 2; ms = run(n); }
    const again = run(n);
    return Math.min(ms, again) / n;
  } catch (e) { return 0; } finally { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindVertexArray(null); gl.useProgram(null); gl.bindTexture(gl.TEXTURE_2D, null); gl.disable(gl.BLEND); for (const f of made) f(); }
}

// Quality never changes while she is being played. Auto picks a tier before the world is built (by the chip's name and by how fast it
// really draws), looks once more at the title, before anything has begun, and from then on watches the real time between frames through a
// whole chapter. If a chapter could not be held, the picture is drawn a step smaller from the next fade on; the tier itself is only
// changed in the middle of a life when even the smallest picture will not do, because that builds every shader again. (On a Windows laptop
// that can take a minute, and it used to happen in the plain dark between two chapters: a black screen, for all anybody could tell.)
export class Quality {
  constructor(renderer) {
    this.listeners = [];
    let saved = null, learned = null, scaled = 0;
    try { saved = localStorage.getItem(KEY); learned = localStorage.getItem(LEARNED); scaled = parseInt(localStorage.getItem(SCALED) || '0', 10) || 0; } catch (e) { /* storage blocked */ }
    const forced = new URLSearchParams(location.search).get('q');
    this.mode = TIERS[forced] ? forced : saved === 'auto' || TIERS[saved] ? saved : 'auto';
    const gl = renderer.getContext();
    this.gpu = guess(gl);
    this.auto = this.gpu.tier;
    if (this.mode === 'auto' && !this.gpu.sure) {
      this.gpu.ms = probe(gl); renderer.resetState();
      const can = !this.gpu.ms ? this.auto : this.gpu.ms > PROBE_LOW ? 'low' : this.gpu.ms > PROBE_MED ? 'medium' : 'high';
      if (ORDER.indexOf(can) < ORDER.indexOf(this.auto)) this.auto = can;
      if (TIERS[learned] && ORDER.indexOf(learned) < ORDER.indexOf(this.auto)) this.auto = learned;
    }
    this.tier = TIERS[this.mode] || TIERS[this.auto];
    // (how small: only ever for Auto. Somebody who picks a tier by hand gets it whole)
    this.step = this.mode === 'auto' && !this.gpu.sure ? Math.max(0, Math.min(SCALES.length - 1, scaled)) : 0;
    this.want = null; // a tier to change to at the next fade
    this.wantStep = null; // or only a smaller picture
    this.begin();
  }

  onChange(fn) { this.listeners.push(fn); }
  get scale() { return this.mode === 'auto' ? SCALES[this.step] : 1; }

  apply(id) {
    this.want = null;
    if (this.tier.id === id) return false;
    this.tier = TIERS[id];
    for (const fn of this.listeners) fn(this.tier);
    this.begin();
    return true;
  }

  // User choice from the pause menu: 'auto' | 'high' | 'medium' | 'low'
  setMode(mode) {
    this.mode = mode;
    try { localStorage.setItem(KEY, mode); } catch (e) { /* storage blocked */ }
    this.apply(mode === 'auto' ? this.auto : mode);
  }

  // (written down for the next visit only)
  setModeOnly(mode) { try { localStorage.setItem(KEY, mode); } catch (e) { /* storage blocked */ } }

  // a new chapter: count afresh
  begin() { this.frames = 0; this.late = 0; this.time = 0; }

  // Once per frame she is in play (gap: real seconds since the last one). Pauses, hidden tabs and loading are not told.
  frame(gap) {
    if (gap > 0.5) return;
    this.frames++; this.time += gap;
    if (gap > 0.021) this.late++;
  }

  // Could what was just seen be held? enough: seconds of play before anything is believed.
  // Under 48 frames a second or a third of the frames late: no.
  // (a chip known to be strong is only doubted when it is far below: an even 30 is what a browser's battery saver
  // gives, and drawing less would not make it one frame faster)
  poor(enough) {
    if (this.mode !== 'auto' || this.time < enough || this.frames < 10) return false;
    const fps = this.frames / this.time;
    return this.gpu.sure ? fps < 24 : fps < 48 || this.late > this.frames / 3;
  }
  smaller(by = 1) {
    this.step = Math.min(SCALES.length - 1, this.step + by);
    try { localStorage.setItem(SCALED, String(this.step)); } catch (e) { /* storage blocked */ }
  }
  lower() {
    const i = ORDER.indexOf(this.tier.id);
    if (i < 1) return null;
    this.auto = ORDER[i - 1]; this.step = 0;
    try { localStorage.setItem(LEARNED, this.auto); localStorage.setItem(SCALED, '0'); } catch (e) { /* storage blocked */ }
    return this.auto;
  }

  // The chapter is over: returns { tier } or { step } to change to in this fade, or null.
  judge(enough = 12) {
    let out = null;
    if (this.poor(enough)) {
      const fps = this.frames / this.time, last = this.step === SCALES.length - 1;
      if (!last) { this.smaller(fps < 26 ? 2 : 1); out = { step: this.step }; }
      else if (fps < 30) { const t = this.lower(); if (t) out = { tier: t }; }
    }
    this.begin();
    return out;
  }
}
