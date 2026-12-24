// Real sun and moon positions for Casey Key, Florida, from astronomy-engine (the same
// library @takram/three-atmosphere uses). Finds full-moon mornings and evenings in the
// nesting and hatching seasons and prints the key moments for the game's showpieces.
//
//   node tools/demos/sky-ephemeris.mjs                 candidates for the default years
//   node tools/demos/sky-ephemeris.mjs --morning 2026-08-28 --evening 2051-06-24
//
// Angles: azimuth in degrees clockwise from north, elevation in degrees above the horizon.
// "geo" is the geometric (airless) direction, which is what the renderer draws, because the
// sky model has no refraction. "app" adds standard refraction (what an almanac lists).
// Game axes: +x north, +y up, +z east, so dir = (cos el cos az, sin el, cos el sin az).
import * as A from 'astronomy-engine';

const LAT = 27.1, LON = -82.5, HEIGHT = 2;
const obs = new A.Observer(LAT, LON, HEIGHT);
const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') ? [...a, [v.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]] : a), []));

const hor = (body, date, refr) => {
  const eq = A.Equator(body, date, obs, true, true);
  const h = A.Horizon(date, obs, eq.ra, eq.dec, refr ? 'normal' : undefined);
  return { az: h.azimuth, el: h.altitude };
};
const iso = (d) => d.toISOString().replace('.000Z', 'Z');
const edt = (d) => new Date(d.getTime() - 4 * 3600e3).toISOString().slice(0, 19).replace('T', ' ') + ' EDT';
const f1 = (x) => x.toFixed(1);
const axes = ({ az, el }) => {
  const a = (az * Math.PI) / 180, e = (el * Math.PI) / 180;
  return [Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)].map((v) => +v.toFixed(3));
};

// time when the sun's geometric elevation crosses `el` (dir +1 rising, -1 setting) after `start`
function sunAt(el, dir, start) {
  const r = A.SearchAltitude(A.Body.Sun, obs, dir, start, 1, el);
  return r ? r.date : null;
}
function row(label, date) {
  const s = hor(A.Body.Sun, date, false), m = hor(A.Body.Moon, date, false);
  const sa = hor(A.Body.Sun, date, true), ma = hor(A.Body.Moon, date, true);
  const ill = A.Illumination(A.Body.Moon, date);
  return {
    label, utc: iso(date), local: edt(date),
    sunAz: +f1(s.az), sunEl: +f1(s.el), sunElApp: +f1(sa.el),
    moonAz: +f1(m.az), moonEl: +f1(m.el), moonElApp: +f1(ma.el),
    moonLit: +(ill.phase_fraction * 100).toFixed(0),
    sunDir: axes(s), moonDir: axes(m),
  };
}
const localMidnightUTC = (ymd) => new Date(ymd + 'T04:00:00Z'); // 00:00 EDT

function morning(ymd) {
  const t0 = localMidnightUTC(ymd);
  const rise = A.SearchRiseSet(A.Body.Sun, obs, +1, t0, 1).date;
  const moonset = A.SearchRiseSet(A.Body.Moon, obs, -1, new Date(rise.getTime() - 6 * 3600e3), 1)?.date;
  return {
    date: ymd, sunrise: rise, moonset,
    rows: [
      row('pre-dawn, astronomical twilight (sun -15)', sunAt(-15, +1, t0)),
      row('nautical dawn (sun -12)', sunAt(-12, +1, t0)),
      row('first light, civil dawn (sun -6)', sunAt(-6, +1, t0)),
      row('blue hour ends (sun -4)', sunAt(-4, +1, t0)),
      row('sunrise (almanac, upper limb, refracted)', rise),
      row('sun disc clear of the horizon in the renderer (sun +0.27 geo)', sunAt(0.27, +1, t0)),
      row('golden hour (sun +6)', sunAt(6, +1, t0)),
      row('golden hour ends (sun +10)', sunAt(10, +1, t0)),
    ],
  };
}
function evening(ymd) {
  const noon = new Date(ymd + 'T16:00:00Z'); // 12:00 EDT
  const set = A.SearchRiseSet(A.Body.Sun, obs, -1, noon, 1).date;
  const moonrise = A.SearchRiseSet(A.Body.Moon, obs, +1, new Date(set.getTime() - 3 * 3600e3), 1).date;
  return {
    date: ymd, sunset: set, moonrise,
    rows: [
      row('golden hour (sun +10)', sunAt(10, -1, noon)),
      row('golden hour, low sun (sun +6)', sunAt(6, -1, noon)),
      row('sun touches the Gulf horizon in the renderer (sun +0.27 geo)', sunAt(0.27, -1, noon)),
      row('sunset (almanac, upper limb, refracted)', set),
      row('afterglow (sun -3)', sunAt(-3, -1, noon)),
      row('dusk, civil (sun -6)', sunAt(-6, -1, noon)),
      row('moonrise (almanac)', moonrise),
      row('nautical dusk (sun -12)', sunAt(-12, -1, noon)),
      row('moonrise + 30 min', new Date(moonrise.getTime() + 30 * 60e3)),
      row('moonrise + 60 min', new Date(moonrise.getTime() + 60 * 60e3)),
    ].sort((a, b) => (a.utc < b.utc ? -1 : 1)),
  };
}
function print(title, r) {
  console.log(`\n## ${title}: ${r.date}`);
  console.log('| moment | UTC | local | sun az | sun el (geo/app) | moon az | moon el (geo/app) | moon lit % | sun dir (x north, y up, z east) | moon dir |');
  console.log('|---|---|---|---|---|---|---|---|---|---|');
  for (const x of r.rows) console.log(`| ${x.label} | ${x.utc} | ${x.local.slice(11)} | ${x.sunAz} | ${x.sunEl} / ${x.sunElApp} | ${x.moonAz} | ${x.moonEl} / ${x.moonElApp} | ${x.moonLit} | ${x.sunDir.join(', ')} | ${x.moonDir.join(', ')} |`);
}

if (args.morning || args.evening) {
  if (args.morning) print('Hatching morning', morning(args.morning));
  if (args.evening) print('Nesting evening', evening(args.evening));
  if (args.json) console.log(JSON.stringify({ morning: args.morning && morning(args.morning), evening: args.evening && evening(args.evening) }, null, 1));
} else {
  // candidates: mornings around the full moons of July to October, evenings around those of May to August
  const yM = +(args.ym || 2026), yE = +(args.ye || 2051);
  const fulls = (year, m0, m1) => {
    const out = [];
    let t = A.SearchMoonPhase(180, new Date(Date.UTC(year, m0 - 1, 1)), 40);
    while (t && t.date < new Date(Date.UTC(year, m1, 1))) { out.push(t.date); t = A.SearchMoonPhase(180, new Date(t.date.getTime() + 20 * 86400e3), 40); }
    return out;
  };
  console.log(`# Morning candidates ${yM} (want the moon 8 to 15 degrees up in the west at sun -15)`);
  for (const fm of fulls(yM, 7, 10)) {
    console.log(`full moon ${iso(fm)}`);
    for (let d = -2; d <= 2; d++) {
      const ymd = new Date(fm.getTime() + d * 86400e3 - 4 * 3600e3).toISOString().slice(0, 10);
      const m = morning(ymd), a = m.rows[0], b = m.rows[2], c = m.rows[4];
      console.log(`  ${ymd}  sun-15 ${a.local.slice(11, 16)} moon el ${a.moonEl} az ${a.moonAz} lit ${a.moonLit}% | civil ${b.local.slice(11, 16)} moon el ${b.moonEl} | sunrise ${c.local.slice(11, 16)} az ${c.sunAz} moon el ${c.moonEl}`);
    }
  }
  console.log(`\n# Evening candidates ${yE} (want moonrise 20 to 50 minutes after sunset)`);
  for (const fm of fulls(yE, 5, 8)) {
    console.log(`full moon ${iso(fm)}`);
    for (let d = -2; d <= 2; d++) {
      const ymd = new Date(fm.getTime() + d * 86400e3 - 4 * 3600e3).toISOString().slice(0, 10);
      const e = evening(ymd);
      const gap = (e.moonrise - e.sunset) / 60e3;
      const mr = row('', e.moonrise), ss = row('', e.sunset);
      console.log(`  ${ymd}  sunset ${edt(e.sunset).slice(11, 16)} az ${ss.sunAz} | moonrise ${edt(e.moonrise).slice(11, 16)} az ${mr.moonAz} (${gap.toFixed(0)} min after sunset) lit ${mr.moonLit}%`);
    }
  }
}
