// The real sky over Casey Key, for the day at sea: the hour it is there, the weather there is, and the moon that is up.
// The worker asks for the weather (worker/index.js), for one fixed point in the Gulf and never for the player's. If there is no answer
// the sea has a sky of its own, as it always had. Everything here is decided in the dark, before she is in the water.
import * as THREE from 'three';
import { skyAt } from '../world/ephemeris.js';
import { U } from '../core/shared.js';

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

// Rain, above the water only: short slanted streaks in a box that goes with the lens. All of it in the shader, one draw
class Rain {
  constructor(scene, n = 2600) {
    this.on = false; this.k = 0;
    const g = new THREE.BufferGeometry(), p = new Float32Array(n * 6), e = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { const x = Math.random(), y = Math.random(), z = Math.random(); for (let j = 0; j < 2; j++) { p[i * 6 + j * 3] = x; p[i * 6 + j * 3 + 1] = y; p[i * 6 + j * 3 + 2] = z; e[i * 2 + j] = j; } }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aEnd', new THREE.BufferAttribute(e, 1));
    this.u = { uTime: U.uTime, uCam: { value: new THREE.Vector3() }, uA: { value: 0 }, uC: { value: new THREE.Color() } };
    this.mesh = new THREE.LineSegments(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, fog: false,
      vertexShader: `uniform float uTime; uniform vec3 uCam; attribute float aEnd; varying float vA;
        void main(){ vec3 B = vec3(26.0, 18.0, 26.0), v = vec3(1.3, -17.0, 2.2), q = position * B + v * uTime * (0.9 + 0.25 * position.x);
          q = mod(q - uCam + B * 0.5, B) - B * 0.5 + uCam; q -= v * aEnd * 0.026; float d = distance(q, uCam); vA = (1.0 - aEnd * 0.7) * smoothstep(1.0, 3.0, d) * smoothstep(13.0, 8.0, d) * step(0.05, q.y);
          gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.0); }`,
      fragmentShader: 'uniform float uA; uniform vec3 uC; varying float vA; void main(){ gl_FragColor = vec4(uC, vA * uA); }' }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 7; this.mesh.visible = false; this.mesh.name = 'rain'; scene.add(this.mesh);
  }
  update(dt, cam, under, atmos) {
    const want = this.on && !under ? 0.5 * this.k : 0; this.u.uA.value += (want - this.u.uA.value) * Math.min(1, dt * 6); this.mesh.visible = this.u.uA.value > 0.01;
    if (this.mesh.visible) { this.u.uCam.value.copy(cam.position); this.u.uC.value.copy(atmos.hemi.color).multiplyScalar(0.6).addScalar(0.22 * (0.2 + 0.8 * U.uDay.value)); }
  }
}

export class Florida {
  constructor(game) { this.game = game; this.w = null; this.asked = 0; this.night = params.has('night'); this.rain = new Rain(game.scene); }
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
  // a swim by night: now, if it is night there and the moon stands well; otherwise the hour of the coming (or this) night when it does.
  // Without a moon it is the last blue light after sunset, with the stars coming out: later than that there is nothing to see at all
  dark(ms = this.now()) {
    // (best of all over the Gulf, not too high: that is where she looks, and it lays a path on the water)
    const good = (t) => { const S = skyAt(t); return S.sunEl < NIGHT && S.moonEl > 7 ? 55 - Math.abs(S.moonEl - 24) - 45 * S.moon.z : 0; };
    if (good(ms) > 50) return ms;
    let set = this.sunset(ms); if (ms < set - 11 * HOUR) set = this.sunset(ms - 12 * HOUR); // (after midnight it is still last night)
    let best = set + 38 * MIN, g = 0;
    for (let t = set + 1 * HOUR; t < set + 12 * HOUR; t += 10 * MIN) { const k = good(t); if (k > g + 0.5) { g = k; best = t; } }
    return best;
  }
  moon(ms = this.dark()) {
    const S = skyAt(ms), before = skyAt(ms - 24 * HOUR).illum, grows = S.illum > before, k = S.illum;
    const i = k < 0.04 ? 0 : k > 0.96 ? 4 : k < 0.4 ? (grows ? 1 : 7) : k < 0.62 ? (grows ? 2 : 6) : grows ? 3 : 5;
    return { name: PHASES[i], lit: k, grows, up: S.moonEl > 4 };
  }

  // every frame of an outing. The storm is only the brightness of the sky and a sound: never a light
  update(dt) {
    const G = this.game, A = G.audio, under = G.atmos.underwater;
    this.rain.update(dt, G.camera, under, G.atmos);
    if (A.ready && A.rain) A.rain(this.rain.on ? this.rain.k * (under ? 0.3 : 1) : 0);
    if (!this.storm) return;
    this.boltT -= dt; const S = this.bolt || (this.bolt = { t: 9, far: 1 });
    if (this.boltT <= 0) { this.boltT = 16 + Math.random() * 26; S.t = 0; S.far = 1 + Math.random() * 4; }
    S.t += dt;
    // (one swell of light with one flicker in it. Never a strobe: three flashes in a second can make somebody ill)
    const f = S.t < 1 ? Math.min(1, S.t * 14) * Math.exp(-S.t * 4.5) * (0.72 + 0.28 * Math.cos(S.t * 17)) : 0; if (f > 0.01) G.atmos.grade.exp *= 1 + 1.1 * f * (under ? 0.5 : 1);
    if (S.t > S.far && S.t - dt <= S.far && A.ready) { A.noiseHit(A.now, 2.6, 'lowpass', 190, 45, 0.34 / S.far ** 0.5, 0.7); A.noiseHit(A.now + 0.5, 3.4, 'lowpass', 110, 35, 0.26 / S.far ** 0.5, 0.7); }
  }
  leave() { this.rain.on = false; this.night = params.has('night'); this.storm = false; this.game.atmos.nightSea = false; this.rain.mesh.visible = false; if (this.game.audio.rain) this.game.audio.rain(0); }

  // ---------------------------------------------------------------- the sky, set out in the dark
  set(seed) {
    const G = this.game, ms = this.night ? this.dark() : this.day(), w = this.w;
    G.skySeed = seed; G.skyClock.hold = false;
    G.setTime(ms); G.runTime(ms + 3 * HOUR, this.night && skyAt(ms).sunEl > -12 ? 0.15 : 1); // (the blue hour is kept)
    // (by night heaped cloud reads as cotton wool: the high kinds only)
    if (w) { const k = skyFor(w); G.setSky(this.night ? (w.cloud >= 38 ? 'veil' : 'clear') : k); } else G.setSky(this.night ? 'veil' : 'day');
    this.at = ms; G.atmos.nightSea = this.night;
    this.rain.on = !!w && w.code >= 51 && w.code < 71 || !!w && w.code >= 80 && (w.code < 85 || w.code >= 95); this.rain.k = w ? (w.code >= 80 ? 1 : w.code >= 61 ? 0.8 : 0.45) : 0; this.storm = !!(w && w.code >= 95); this.boltT = 14;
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
