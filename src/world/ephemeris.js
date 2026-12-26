// Where the sun and moon really are over Casey Key (27.10 N, 82.47 W).
//
// Her story is pinned to two real nights. She hatches before dawn on 28 August 2026,
// under a full moon sinking toward the Gulf while first light grows behind the dunes.
// Decades later she nests on the evening of a 30 June, under a full moon rising behind
// the dunes after the sun has set over the Gulf. Sixty nights after a 30 June nesting
// is a 28 August hatching: two lunations apart, so her own clutch hatches under the
// same setting full moon she did. (Years differ; the sky of these two dates is reused.)
//
// World axes: +x north, +y up, +z east. The Gulf is west (-z), the dunes east (+z).
import * as THREE from 'three';
import * as Astronomy from 'astronomy-engine';
import { clamp } from '../core/util.js';

export const SITE = { lat: 27.1, lon: -82.47, height: 2 };
const T = (iso) => Date.parse(iso);

// Named moments (UTC; local time is EDT = UTC - 4).
export const MOMENT = {
  // 28 August: the hatching morning
  title: T('2026-08-28T10:42:00Z'), // 06:42 blue hour, the moon low over the Gulf (the same sky she will hatch under)
  hatch: T('2026-08-28T10:18:00Z'),
  runStart: T('2026-08-28T10:30:00Z'), // 06:30, still night with a glow in the east
  firstLight: T('2026-08-28T10:44:00Z'), // civil dawn
  runEnd: T('2026-08-28T11:00:00Z'), // 07:00, the sky on fire behind the dunes
  sunrise: T('2026-08-28T11:07:30Z'),
  surfEnd: T('2026-08-28T11:24:00Z'), // sun 3 degrees up over the island
  morning: T('2026-08-28T12:40:00Z'), // 08:40, sun 19 degrees
  noon: T('2026-08-28T16:30:00Z'), // 12:30, sun high
  afternoon: T('2026-08-28T20:00:00Z'), // 16:00
  // 30 June: the gathering, the journey home and the nesting night
  gathering: T('2026-06-30T21:40:00Z'), // 17:40, sun 35 degrees in the west
  golden: T('2026-06-30T23:25:00Z'), // 19:25, sun 12 degrees
  journeyStart: T('2026-06-30T23:35:00Z'),
  sunset: T('2026-07-01T00:28:20Z'), // 20:28, sun on the Gulf horizon
  dusk: T('2026-07-01T00:50:00Z'),
  moonrise: T('2026-07-01T01:22:00Z'), // 21:22, behind the dunes
  nestEnd: T('2026-07-01T02:05:00Z'), // 22:05, moon 7 degrees up
};

// One light per chapter: where its sky stands when the screen comes up, and how many sky minutes pass in a minute of play.
// Slow enough that nobody sees it move (the sun crosses its own width in two minutes at 1x). Never tied to where she is,
// and never faster than MAX_RATE: a sky that has to be somewhere else changes in the dark between two chapters.
export const MAX_RATE = 6;
const at = (m, min) => MOMENT[m] + min * 60e3;
export const LIGHT = {
  hatching: [at('firstLight', -3), 1],
  run: [at('firstLight', -1), 1],
  surf: [at('sunrise', 40), 2],
  growing: [at('morning', 100), 6],
  gathering: [at('gathering', 0), 4],
  journey: [at('sunset', -105), 3],
  nesting: [at('sunset', 124), 2], // (half past ten: the full moon stands twelve degrees over the dunes, clear of the roofs. It was the gray half hour after sunset)
  finale: [at('firstLight', 0), 1],
};

const observer = new Astronomy.Observer(SITE.lat, SITE.lon, SITE.height);
const RAD = Math.PI / 180;

function horizon(body, date) {
  const eq = Astronomy.Equator(body, date, observer, true, true);
  const h = Astronomy.Horizon(date, observer, eq.ra, eq.dec, 'normal');
  return h;
}
const dirOf = (az, alt, out) => {
  const a = az * RAD, e = alt * RAD;
  return out.set(Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a));
};

// Sun and moon at a moment (ms since epoch). Cached for a quarter second of sky time.
const cache = { key: NaN, out: null };
export function skyAt(ms, out) {
  out = out || { sun: new THREE.Vector3(), moon: new THREE.Vector3(), sunEl: 0, sunAz: 0, moonEl: 0, moonAz: 0, illum: 1 };
  const key = Math.round(ms / 250);
  if (cache.key === key && cache.out) { const c = cache.out; out.sun.copy(c.sun); out.moon.copy(c.moon); out.sunEl = c.sunEl; out.sunAz = c.sunAz; out.moonEl = c.moonEl; out.moonAz = c.moonAz; out.illum = c.illum; return out; }
  const date = new Date(ms);
  const s = horizon(Astronomy.Body.Sun, date), m = horizon(Astronomy.Body.Moon, date);
  out.sunEl = s.altitude; out.sunAz = s.azimuth; out.moonEl = m.altitude; out.moonAz = m.azimuth;
  dirOf(s.azimuth, s.altitude, out.sun); dirOf(m.azimuth, m.altitude, out.moon);
  out.illum = Astronomy.Illumination(Astronomy.Body.Moon, date).phase_fraction;
  cache.key = key;
  cache.out = { sun: out.sun.clone(), moon: out.moon.clone(), sunEl: out.sunEl, sunAz: out.sunAz, moonEl: out.moonEl, moonAz: out.moonAz, illum: out.illum };
  return out;
}

// The old 0..1 "day" value that much of the look is tuned on, from the sun's height.
const KEYS = [[-18, 0], [-6.5, 0.2], [0, 0.33], [4.5, 0.42], [17, 0.6], [59.1, 1]];
export function dayFromElevation(el) {
  if (el <= KEYS[0][0]) return 0;
  for (let i = 0; i < KEYS.length - 1; i++) {
    const [e0, d0] = KEYS[i], [e1, d1] = KEYS[i + 1];
    if (el <= e1) return d0 + (d1 - d0) * clamp((el - e0) / (e1 - e0), 0, 1);
  }
  return 1;
}

// The world's clock. In co-op its three numbers (ms, target, rate) are shared state.
export class SkyClock {
  constructor() {
    this.ms = MOMENT.title;
    this.target = null; // { ms, rate } ease toward a moment
    this.now = skyAt(this.ms);
    this.day = dayFromElevation(this.now.sunEl);
    this.on = true; // false: the legacy day value drives the sky (debug spots)
    this.hold = false; // true: chapters cannot move the clock (photo mode, captures)
  }
  set(ms) { this.ms = ms; this.target = null; this.on = true; this.refresh(); }
  // move toward a moment at `rate` sky-seconds per second (never backward)
  runTo(ms, rate) { if (this.hold) return; this.target = { ms, rate: Math.min(rate, MAX_RATE) }; this.on = true; }
  update(dt) {
    if (this.target && this.ms < this.target.ms) this.ms = Math.min(this.target.ms, this.ms + dt * 1000 * this.target.rate);
    this.refresh();
  }
  refresh() {
    skyAt(this.ms, this.now);
    this.day = dayFromElevation(this.now.sunEl);
  }
  // local wall-clock text, e.g. "6:42 am"
  label() {
    const d = new Date(this.ms - 4 * 3600e3);
    const h = d.getUTCHours(), m = d.getUTCMinutes();
    return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
  }
}
