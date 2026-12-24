// The photo scrapbook: every picture saved in photo mode is also kept here as a small print with a caption.
// Newest first, twenty-four at most (the oldest gives up its place). Prints live in IndexedDB, which holds
// images comfortably where localStorage would not; if the browser has none, they last for this visit.
const DB = 'hatchling.scrapbook', STORE = 'prints';
export const MAX_PRINTS = 24;
export const PRINT_W = 480;

const wrap = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });

export class Scrapbook {
  constructor() {
    this.items = []; // { id, t, caption, blob, w, h }, newest first
    this.db = null;
    this.onChange = null;
    this.urls = new Map();
    this.ready = this.open();
  }

  async open() {
    try {
      if (typeof indexedDB === 'undefined') throw new Error('no IndexedDB');
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'id' }); };
      // (a browser that never answers must not leave the book waiting)
      this.db = await Promise.race([wrap(req), new Promise((_, rej) => setTimeout(() => rej(new Error('IndexedDB did not open')), 4000))]);
      const all = await wrap(this.db.transaction(STORE).objectStore(STORE).getAll());
      this.items = all.filter((p) => p && p.blob).sort((a, b) => b.id - a.id);
    } catch (e) { this.db = null; }
    if (this.onChange) this.onChange();
    return this.items;
  }
  get persistent() { return !!this.db; }

  store(mode) { return this.db.transaction(STORE, mode).objectStore(STORE); }

  // Copy the frame now (the drawing buffer is only good until this task ends), encode it afterwards.
  keep(source, caption) {
    const w = PRINT_W, h = Math.max(1, Math.round(w * source.height / source.width));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, w, h);
    return new Promise((resolve) => {
      c.toBlob(async (blob) => {
        if (!blob) { resolve(null); return; }
        await this.ready;
        const last = this.items[0];
        const p = { id: Math.max(Date.now(), last ? last.id + 1 : 0), t: Date.now(), caption: String(caption || '').slice(0, 160), blob, w, h };
        this.items.unshift(p);
        const gone = this.items.splice(MAX_PRINTS);
        if (this.db) {
          try { const s = this.store('readwrite'); s.put(p); for (const g of gone) s.delete(g.id); } catch (e) { /* kept in memory */ }
        }
        for (const g of gone) this.release(g.id);
        if (this.onChange) this.onChange();
        resolve(p);
      }, 'image/jpeg', 0.86);
    });
  }

  remove(id) {
    const i = this.items.findIndex((p) => p.id === id);
    if (i < 0) return;
    this.items.splice(i, 1);
    this.release(id);
    if (this.db) { try { this.store('readwrite').delete(id); } catch (e) { /* gone from this visit anyway */ } }
    if (this.onChange) this.onChange();
  }

  // an address the page can show (made once per print)
  url(p) {
    let u = this.urls.get(p.id);
    if (!u) { u = URL.createObjectURL(p.blob); this.urls.set(p.id, u); }
    return u;
  }
  release(id) { const u = this.urls.get(id); if (u) { URL.revokeObjectURL(u); this.urls.delete(id); } }
}
