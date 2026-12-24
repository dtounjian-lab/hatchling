import * as A from 'astronomy-engine';
const obs = new A.Observer(27.10, -82.47, 2);
const at = (iso) => {
  const d = new Date(iso);
  const f = (body) => { const eq = A.Equator(body, d, obs, true, true); const h = A.Horizon(d, obs, eq.ra, eq.dec, 'normal'); return [h.azimuth.toFixed(1), h.altitude.toFixed(1)]; };
  const local = new Date(d.getTime() - 4 * 3600e3).toISOString().slice(11, 16);
  return `${iso} (EDT ${local})  sun az/el ${f(A.Body.Sun)}  moon az/el ${f(A.Body.Moon)}  illum ${(A.Illumination(A.Body.Moon, d).phase_fraction * 100).toFixed(0)}%`;
};
console.log('Full moons 2026:'); let t = new Date('2026-05-01T00:00:00Z');
for (let i = 0; i < 6; i++) { const fm = A.SearchMoonPhase(180, t, 40); console.log(' ', fm.date.toISOString()); t = new Date(fm.date.getTime() + 5 * 86400e3); }
console.log('Hatching morning, 2026-08-28:');
for (const h of ['10:00', '10:15', '10:30', '10:40', '10:50', '11:00', '11:06', '11:15', '11:30', '12:00']) console.log(' ', at(`2026-08-28T${h}:00Z`));
const day = new Date('2026-08-28T04:00:00Z');
console.log('  sunrise', A.SearchRiseSet(A.Body.Sun, obs, +1, day, 1).date.toISOString(), 'moonset', A.SearchRiseSet(A.Body.Moon, obs, -1, day, 1).date.toISOString(), 'civil dawn', A.SearchAltitude(A.Body.Sun, obs, +1, day, 1, -6).date.toISOString(), 'naut dawn', A.SearchAltitude(A.Body.Sun, obs, +1, day, 1, -12).date.toISOString());
for (const dd of ['2026-06-30', '2026-07-01']) {
  console.log('Nesting evening', dd);
  const ev = new Date(dd + 'T22:00:00Z');
  console.log('  sunset', A.SearchRiseSet(A.Body.Sun, obs, -1, ev, 1).date.toISOString(), 'moonrise', A.SearchRiseSet(A.Body.Moon, obs, +1, ev, 1).date.toISOString(), 'civil dusk', A.SearchAltitude(A.Body.Sun, obs, -1, ev, 1, -6).date.toISOString(), 'naut dusk', A.SearchAltitude(A.Body.Sun, obs, -1, ev, 1, -12).date.toISOString());
}
for (const h of ['2026-06-30T23:30', '2026-07-01T00:00', '2026-07-01T00:20', '2026-07-01T00:28', '2026-07-01T00:45', '2026-07-01T01:00', '2026-07-01T01:30', '2026-07-01T02:00', '2026-07-01T02:30']) console.log(' ', at(h + ':00Z'));
