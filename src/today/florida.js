// The real sky over Casey Key, for the day at sea: the hour it is there, the weather there is, and the moon that is up.
// The worker asks for the weather (worker/index.js), for one fixed point in the Gulf and never for the player's. If there is no answer
// the sea has a sky of its own, as it always had. Everything here is decided in the dark, before she is in the water.
import { skyAt } from '../world/ephemeris.js';

const MIN = 60e3, HOUR = 60 * MIN, params = new URLSearchParams(location.search);
// a test may say what it is: ?florida=2026-08-12T02:30Z,95,60,78 (when, weather code, cloud in percent, degrees), and ?night
const TEST = (params.get('florida') || '').split(',');
export const DAY_FROM = 7; // the sun this high (degrees) is day enough to swim in; lower, and it is the end of the afternoon instead
export const BEFORE_SUNSET = 50; // minutes: the light there is then
const NIGHT = -13; // and lower than this is night
// (by the clock on the wall of the bait shop: Florida has summer time from the second Sunday of March to the first of November)
const wall = (ms, o) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', ...o }).format(ms);

const WORDS = [[95, 'thunder'], [85, 'snow, somehow'], [80, 'showers'], [71, 'snow, somehow'], [61, 'rain'], [51, 'light rain'], [45, 'fog']];
export const words = (w) => { for (const [c, t] of WORDS) if (w.code >= c) return t; return w.cloud >= 85 ? 'gray' : w.cloud >= 55 ? 'cloudy' : w.cloud >= 25 ? 'some cloud' : 'clear'; };
// which of the game's good skies is most like it. (Gray stops at broken cloud: how far one can see is never taken away)
export const skyFor = (w) => (w.code >= 95 ? 'towering' : w.code >= 45 || w.cloud >= 62 ? 'broken' : w.cloud >= 38 ? 'cirrus' : w.cloud >= 12 ? 'fair' : 'clear');

const PHASES = ['New moon', 'Young moon', 'Half moon', 'Nearly full', 'Full moon', 'Just past full', 'Half moon', 'Old moon'];

// the moon as it is tonight, small: the lit side is on the right while it grows (Florida is north of the sun's path)
export const moonIcon = (M) => {
  const k = Math.min(0.995, Math.max(0.005, M.lit)), rx = Math.abs(1 - 2 * k) * 9, right = M.grows ? 1 : 0;
  return `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" class="dark"/><path d="M12 3A9 9 0 0 ${right} 12 21A${rx.toFixed(2)} 9 0 0 ${k > 0.5 ? right : 1 - right} 12 3Z" class="lit"/></svg>`;
};

export class Florida {
  constructor(game) { this.game = game; this.w = null; this.asked = 0; this.night = params.has('night'); }
  now() { return TEST[0] ? Date.parse(TEST[0]) || Date.now() : Date.now(); }

  // asked while the title is up, and again if that was long ago. Never waited for longer than two seconds
  async ask() {
    if (TEST.length > 1) { this.w = { code: +TEST[1] || 0, cloud: +TEST[2] || 0, f: +TEST[3] || 80, wind: 8 }; return this.w; }
    if (this.w && Date.now() - this.asked < 20 * MIN) return this.w;
    if (this.asking) return this.asking;
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), 2000);
    this.asking = fetch('/room/weather', { signal: stop.signal }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
      .then((w) => { clearTimeout(t); this.asking = null; this.asked = Date.now(); this.w = w && Number.isFinite(w.f) && Number.isFinite(w.code) && Number.isFinite(w.cloud) ? w : null; return this.w; });
    return this.asking;
  }

  // for the other one in the room: the same sky, whoever was first
  say() { return { n: this.night ? 1 : 0, w: this.w }; }
  adopt(o) { this.night = !!o.n; if (o.w) this.w = o.w; }

  // ---------------------------------------------------------------- the hour
  // The moment the sun goes down on the Florida day that `ms` is in
  sunset(ms) {
    // noon there, near enough (17:30 UTC), and then on until it has gone
    const noon = Math.floor((ms - 5 * HOUR) / (24 * HOUR)) * 24 * HOUR + 17.5 * HOUR;
    let a = noon, b = noon + 9 * HOUR;
    for (let i = 0; i < 22; i++) { const m = (a + b) / 2; if (skyAt(m).sunEl > -0.3) a = m; else b = m; }
    return a;
  }
  // where the sky stands when she goes in: the real hour by day, the end of that afternoon once it is dark there
  day(ms = this.now()) { return skyAt(ms).sunEl >= DAY_FROM ? ms : this.sunset(ms) - BEFORE_SUNSET * MIN; }
  // a swim by night: now, if it is night there with the moon up; otherwise the hour of the coming (or this) night when the moon stands
  // well. Without a moon worth the name it is ten in the evening, under the stars
  dark(ms = this.now()) {
    const good = (t) => { const S = skyAt(t); return S.sunEl < NIGHT ? (S.moonEl > 4 ? 60 - Math.abs(S.moonEl - 38) : 0) : -1; };
    if (good(ms) > 25) return ms;
    let set = this.sunset(ms); if (ms < set - 11 * HOUR) set = this.sunset(ms - 12 * HOUR); // (after midnight it is still last night)
    let best = set + 2.2 * HOUR, g = 0;
    for (let t = set + 1 * HOUR; t < set + 11 * HOUR; t += 12 * MIN) { const k = good(t); if (k > g + 0.5) { g = k; best = t; } }
    return best;
  }
  moon(ms = this.dark()) {
    const S = skyAt(ms), before = skyAt(ms - 24 * HOUR).illum, grows = S.illum > before, k = S.illum;
    const i = k < 0.04 ? 0 : k > 0.96 ? 4 : k < 0.4 ? (grows ? 1 : 7) : k < 0.62 ? (grows ? 2 : 6) : grows ? 3 : 5;
    return { name: PHASES[i], lit: k, grows, up: S.moonEl > 4 };
  }

  // ---------------------------------------------------------------- the sky, set out in the dark
  set(seed) {
    const G = this.game, ms = this.night ? this.dark() : this.day(), w = this.w;
    G.skySeed = seed; G.skyClock.hold = false;
    G.setTime(ms); G.runTime(ms + 3 * HOUR, 1);
    // (by night heaped cloud reads as cotton wool: the high kinds only)
    if (w) { const k = skyFor(w); G.setSky(this.night ? (w.cloud >= 38 ? 'veil' : 'clear') : k); } else G.setSky(this.night ? 'veil' : 'day');
    this.at = ms;
  }
  // the line on the card as it begins
  line() {
    const w = this.w, up = (t) => t.charAt(0).toUpperCase() + t.slice(1);
    if (this.night) { const M = this.moon(this.at); return `${M.lit < 0.04 ? 'No moon, all the stars' : M.up ? M.name : `${M.name}, already down`}${w ? ` · ${w.f}° and ${words(w)}` : ''}`; }
    return w ? `${up(words(w))}, ${w.f}° over Casey Key · Three small things to do` : '';
  }
  // what a print says under it: "Casey Key, 24 December, 75°, light rain"
  stamp(ms = this.now()) { const w = this.w, d = `${wall(ms, { day: 'numeric' })} ${wall(ms, { month: 'long' })}`; return w ? `Casey Key, ${d}, ${w.f}°, ${words(w)}` : `Casey Key, ${d}`; }
}
