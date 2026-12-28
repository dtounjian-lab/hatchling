// The volunteer's page of notes on the nest she has just marked, written line by line while she does it. A small sheet at the side of the picture
import { SITES } from '../play/clutch.js';

const REMARK = (C) => {
  const S = C.surf || {}, n = C.dug.length;
  if (n > 1 && C.dug.every((d) => d.shut)) return 'Two of them on this beach tonight';
  if ((S.best || 0) >= 18) return 'She came in on a wave';
  return { oats: 'She dug a long time among the roots', dunes: 'She took her time', log: 'Out of the wind, a quiet spot', beach: 'She chose the open sand', low: 'Close to the tide, watch this one' }[C.site.id] || 'She took her time';
};

export class Notes {
  constructor(C) {
    const G = C.game, no = 100 + (Math.abs(Math.round(C.sites[1].z * 37 + (G.worldSeed || 7))) % 87) + (C.nth || 0), min = 12 + (no % 41), theirs = C.site.hatched && G.coop && G.coop.partner, who = (theirs && theirs.species) || G.species, n = theirs ? C.site.eggs || 0 : C.count || G.stats.eggs || 0; // (it may be the other one's nest)
    const L = [[`Nest ${no}`, 'b'], [`June 30 \u00b7 10:${min} pm`], [`${who.name}${n ? ` \u00b7 about ${Math.round(n / 5) * 5} eggs` : ''}`], [(SITES[C.site.id] || SITES.dunes).name], [REMARK(C), 'i']];
    this.el = document.createElement('div'); this.el.className = 'patrol-notes';
    this.rows = L.map(([t, tag]) => { const e = document.createElement(tag || 'p'); e.textContent = t; this.el.append(e); return e; });
    const k = document.createElement('small'); k.textContent = 'Space \u00b7 sixty nights on'; this.el.append(k); this.rows.push(k); document.body.append(this.el);
  }
  tell(t) { if (!this.el) return; if (t > 3.4) this.el.classList.add('on'); this.rows.forEach((r, i) => { if (t > 4.2 + i * 1.5) r.classList.add('on'); }); }
  end() { const e = this.el; this.el = null; if (!e) return; e.classList.remove('on'); setTimeout(() => e.remove(), 900); }
}
