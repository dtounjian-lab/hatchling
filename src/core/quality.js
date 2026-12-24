// Graphics quality tiers. "Auto" measures the real frame cost (GPU timer queries
// when available, CPU time otherwise) and steps down a tier when frames run long,
// or back up when there is plenty of headroom. The choice persists in localStorage.
import { GpuTimer } from './gputimer.js';

export const TIERS = {
  high: {
    id: 'high', label: 'High',
    cascades: 3, fftN: 128, ssr: true, shadow: 2048, shafts: 0.5, shaftSteps: 28,
    caustics: 2, causticRes: 512, causticGrid: 224, dof: true, smaa: true, maxPR: 1.5, detail: true, ao: 14, aoScale: 0.5, sandRes: 2048, sandPatch: 320, trackRes: 4096, aniso: 16,
    // (cloudRes: the live clouds are marched at this fraction of the frame every frame, with no upscaling over time.
    // The library's default fills a sixteenth of the pixels a frame and leans on history, which a moving camera
    // rejects: it showed as a stipple over every cloud whenever she moved, and cost a little more)
    clouds: 'high', cloudRes: 0.75, cloudShafts: false, cloudCascades: 3, cubeSize: 256, cubeEvery: 2, cubeClouds: 'low',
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
const KEY = 'hatchling.quality';
const BUDGET = 14.5; // ms: step down above this (60 fps with headroom)
const ROOMY = 6.0; // ms: room to step up below this

export class Quality {
  constructor(renderer) {
    this.timer = new GpuTimer(renderer.getContext());
    this.listeners = [];
    let saved = null;
    try { saved = localStorage.getItem(KEY); } catch (e) { /* storage blocked */ }
    const forced = new URLSearchParams(location.search).get('q');
    this.mode = TIERS[forced] ? forced : saved === 'auto' || TIERS[saved] ? saved : 'auto';
    this.tier = TIERS[this.mode] || TIERS.high;
    this.samples = [];
    this.settle = 3; // seconds to ignore after a change (shader compiles, warm-up)
    this.good = 0; // seconds of headroom in a row
    this.bad = 0; // slow measurement windows in a row
    this.retryAfter = 45; // seconds of headroom before retrying a tier it left (doubles each time)
    this.ceiling = 'high'; // auto only retries a tier it had to leave after long headroom
    this.lastCost = 0;
  }

  onChange(fn) { this.listeners.push(fn); }

  apply(id) {
    if (this.tier.id === id) return;
    this.tier = TIERS[id];
    this.samples.length = 0;
    this.settle = 3;
    this.good = 0;
    for (const fn of this.listeners) fn(this.tier);
  }

  // User choice from the pause menu: 'auto' | 'high' | 'medium' | 'low'
  setMode(mode) {
    this.mode = mode;
    try { localStorage.setItem(KEY, mode); } catch (e) { /* storage blocked */ }
    if (mode === 'auto') { this.ceiling = 'high'; this.settle = 3; this.samples.length = 0; return; }
    this.apply(mode);
  }

  begin() { this.timer.begin(); }
  end() { this.timer.end(); }

  // Once per rendered frame: dt (s) and the CPU cost of update + render submission (ms).
  frame(dt, cpuMs) {
    this.timer.poll();
    const gpu = this.timer.last;
    const cost = Math.max(cpuMs, gpu ?? 0, gpu === null && dt > 0.019 ? dt * 1000 : 0);
    this.lastCost = cost;
    if (this.mode !== 'auto') return;
    if (this.settle > 0) { this.settle -= dt; return; }
    this.samples.push(cost);
    if (this.samples.length < 90) return;
    const s = this.samples.slice().sort((a, b) => a - b);
    const p75 = s[Math.floor(s.length * 0.75)];
    const elapsed = this.samples.length * Math.max(dt, 1 / 120);
    this.samples.length = 0;
    const i = ORDER.indexOf(this.tier.id);
    if (p75 > BUDGET && i > 0) {
      // two slow windows in a row, so a one-off hitch (shader compiles) never costs a tier
      this.good = 0;
      if (++this.bad >= 2) {
        this.bad = 0;
        this.ceiling = ORDER[i - 1];
        this.retryAfter = Math.min(this.retryAfter * 2, 600);
        this.apply(ORDER[i - 1]);
      }
    } else if (p75 < ROOMY && i < ORDER.length - 1) {
      this.bad = 0;
      this.good += elapsed;
      if (i < ORDER.indexOf(this.ceiling) ? this.good > 12 : this.good > this.retryAfter) { this.ceiling = ORDER[i + 1]; this.apply(ORDER[i + 1]); }
    } else { this.good = 0; this.bad = 0; }
  }
}
