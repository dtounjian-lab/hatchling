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
const KEY = 'hatchling.quality', LEARNED = 'hatchling.autoTier';

// What the graphics chip can be expected to hold, from its name alone. Asked once, before the world is built.
function guess(gl) {
  let name = '';
  try {
    const e = gl.getExtension('WEBGL_debug_renderer_info');
    name = String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
  } catch (e) { /* the browser keeps it to itself */ }
  const touch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches && !window.matchMedia('(pointer: fine)').matches;
  if (/swiftshader|llvmpipe|software|basic render/i.test(name)) return { name, tier: 'low', sure: true };
  if (touch || /adreno|mali|powervr|apple a\d/i.test(name)) return { name, tier: 'low', sure: false };
  if (/apple m\d+ (pro|max|ultra)|apple m[3-9]\b|apple m\d\d|rtx|radeon rx [5-9]|radeon pro|geforce gtx 1[06-9][6-9]0|arc\b.*a7/i.test(name)) return { name, tier: 'high', sure: true };
  if (/apple m[12]\b|apple gpu/i.test(name)) return { name, tier: 'high', sure: false };
  if (/intel|uhd|iris|vega|mx\d{3}/i.test(name)) return { name, tier: 'medium', sure: false };
  return { name, tier: 'high', sure: false };
}

// Quality never changes while she is being played. Auto picks a tier before the world is built, watches the real
// time between frames through a whole chapter, and if a chapter could not be held it steps down one tier at the
// next fade between chapters. It never steps back up in the middle of a life. (It used to act on GPU timer queries.
// Under Metal those overlap from frame to frame and read two to three times too long: a Mac that held 60 frames a
// second on High was sent to Low within twelve seconds, and each step rebuilt every shader in plain sight.)
export class Quality {
  constructor(renderer) {
    this.listeners = [];
    let saved = null, learned = null;
    try { saved = localStorage.getItem(KEY); learned = localStorage.getItem(LEARNED); } catch (e) { /* storage blocked */ }
    const forced = new URLSearchParams(location.search).get('q');
    this.mode = TIERS[forced] ? forced : saved === 'auto' || TIERS[saved] ? saved : 'auto';
    this.gpu = guess(renderer.getContext());
    this.auto = this.gpu.tier;
    if (!this.gpu.sure && TIERS[learned] && ORDER.indexOf(learned) < ORDER.indexOf(this.auto)) this.auto = learned;
    this.tier = TIERS[this.mode] || TIERS[this.auto];
    this.want = null; // a tier to change to at the next fade
    this.begin();
  }

  onChange(fn) { this.listeners.push(fn); }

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

  // a new chapter: count afresh
  begin() { this.frames = 0; this.late = 0; this.time = 0; }

  // Once per frame she is in play (gap: real seconds since the last one). Pauses, hidden tabs and loading are not told.
  frame(gap) {
    if (gap > 0.5) return;
    this.frames++; this.time += gap;
    if (gap > 0.021) this.late++;
  }

  // The chapter is over: could it be held? Asks for the next tier down only on plain evidence: twenty seconds of play
  // or more, with under 48 frames a second or a third of the frames late.
  judge() {
    if (this.mode === 'auto' && this.time > 20) {
      const fps = this.frames / this.time, i = ORDER.indexOf(this.tier.id);
      // (a chip known to be strong is only doubted when it is far below: an even 30 is what a browser's battery saver
      // gives, and drawing less would not make it one frame faster)
      const poor = this.gpu.sure ? fps < 24 : fps < 48 || this.late > this.frames / 3;
      if (poor && i > 0) {
        this.want = this.auto = ORDER[i - 1];
        try { localStorage.setItem(LEARNED, this.auto); } catch (e) { /* storage blocked */ }
      }
    }
    this.begin();
    return this.want;
  }
}
