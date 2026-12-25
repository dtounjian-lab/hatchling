// Her shell, her way: the designer on the title screen. The turtle on the sand is the picture: the lens comes down to
// her, she turns slowly, and whatever is touched is on her shell the same moment. Drag to turn her by hand.
// What a design is and how it is painted: src/paint/shellArt.js. How it lies on the shell: turtleModel.js.
import * as THREE from 'three';
import { PATTERNS, COLORS, FINISHES, patternOf, code, decode, loadDesign, saveDesign, surprise, drawPreview } from '../paint/shellArt.js';
import { clamp, damp } from '../core/util.js';

const COOL = new THREE.Color(0xd6e4ff), WARM = new THREE.Color(0xfff0de), LAMP = [1.35, 13]; // (how bright the lamp is over a hatchling, and what a grown one needs on top)
const $ = (id) => document.getElementById(id), _o = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), _at = new THREE.Vector3();

export class ShellDesigner {
  constructor(game) {
    this.game = game;
    const p = new URLSearchParams(location.search).get('shell'); // (?shell=waves.4.10.pearl: a test, or a design somebody sent)
    this.design = decode(p) || loadDesign();
    this.open = false; this.k = 0; this.spin = 0.4; this.pitch = 0.82; this.rest = 0; this.grown = false; this.drag = null;
    this.own = this.design.p !== 'natural'; // (once she has picked colors, a new pattern keeps them)
    this.wear();
    this.build();
  }
  wear() { const P = this.game.player; if (P) P.model.setDesign(this.design); }

  set(patch, quiet) {
    const G = this.game, d = { ...this.design, ...patch };
    if (code(d) === code(this.design)) return;
    this.design = d; saveDesign(d); this.wear(); this.draw();
    // (the other one sees it at once, too)
    if (G.coop) { G.coop.wearSaid = undefined; G.coop.albumT = Math.min(G.coop.albumT ?? 0.4, 0.4); }
    if (G.showLineage) G.showLineage();
    if (!quiet) { G.hop = Math.max(G.hop || 0, 0.55); G.look = 0.5; }
  }
  note(f, v = 0.05) { const A = this.game.audio; if (A && A.ready && A.pluck) { try { A.pluck(A.now, f, v); } catch (e) { /* silent */ } } }

  // ---------------------------------------------------------------- the screen
  build() {
    const el = (this.el = $('shellshop')); if (!el) return;
    el.querySelector('.ss-patterns').innerHTML = PATTERNS.map((p) => `<button class="ss-tile" data-p="${p.id}"><canvas></canvas><span>${p.name}</span></button>`).join('');
    for (const k of ['a', 'b']) el.querySelector(`.ss-colors[data-k="${k}"]`).innerHTML = COLORS.map((c, i) => `<button class="ss-dot" data-i="${i}" style="--c:${c.hex}" title="${c.name}" aria-label="${k === 'a' ? 'Main' : 'Second'} color: ${c.name}"></button>`).join('');
    el.querySelector('.ss-finishes').innerHTML = FINISHES.map((f) => `<button class="ss-chip" data-f="${f.id}">${f.name}</button>`).join('');
    el.addEventListener('click', (e) => {
      this.game.audio.init();
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.p) { const p = patternOf(b.dataset.p); this.set({ p: p.id, ...(p.c && !this.own ? { a: p.c[0], b: p.c[1] } : {}) }); this.note(392 + PATTERNS.indexOf(p) * 22); }
      else if (b.classList.contains('ss-dot')) {
        const k = b.parentElement.dataset.k, i = +b.dataset.i; this.own = true;
        // (a color on a plain shell: then she wants it painted)
        this.set({ [k]: i, ...(this.design.p === 'natural' ? { p: 'waves' } : {}) }); this.note(330 + i * 26);
      } else if (b.dataset.f) { this.set({ f: b.dataset.f }); this.note(523); }
      else if (b.dataset.g !== undefined) { this.grown = b.dataset.g === '1'; this.draw(); }
    });
    $('ssSurprise').onclick = () => this.surprise();
    $('ssDone').onclick = () => this.show(false);
    $('shellBtn').onclick = () => { this.game.audio.init(); this.show(true); };
    const stage = el.querySelector('.ss-stage');
    stage.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; this.drag = [e.clientX, e.clientY]; try { stage.setPointerCapture(e.pointerId); } catch (x) { /* fine without */ } });
    stage.addEventListener('pointermove', (e) => {
      if (!this.drag) return;
      const dx = e.clientX - this.drag[0], dy = e.clientY - this.drag[1]; this.drag = [e.clientX, e.clientY];
      this.game.player.yaw += dx * 0.011; this.spin = clamp(dx * 0.5, -5, 5); this.pitch = clamp(this.pitch + dy * 0.006, 0.2, 1.45); this.rest = 2.2;
    });
    for (const t of ['pointerup', 'pointercancel']) stage.addEventListener(t, () => { this.drag = null; });
    this.mini();
  }
  // (the stakes and the tape round the nest stand in the way of a grown one)
  stakes(on) { const L = this.game.landmarks; if (L && L.stakes) L.stakes.visible = on; }
  surprise() { this.own = true; this.set(surprise(this.design)); this.game.hop = 1; this.game.look = 1; [523, 659, 784].forEach((f, i) => setTimeout(() => this.note(f, 0.045), i * 70)); }
  show(on) {
    if (!this.el || (on && this.game.state !== 'title')) return;
    this.open = on; this.el.classList.toggle('show', on); this.el.setAttribute('aria-hidden', on ? 'false' : 'true');
    document.body.classList.toggle('designing', on);
    const G = this.game;
    if (on) { this.home = G.rig.override; this.view = { pos: this.home.pos.clone(), look: this.home.look.clone(), fov: this.home.fov, follow: 60, lambda: 60 }; G.rig.override = this.view; this.rest = 0; this.draw(); this.stakes(false); $('ssDone').focus({ preventScroll: true }); }
    else { this.grown = false; this.mini(); $('shellBtn').focus({ preventScroll: true }); }
  }
  draw() {
    if (!this.el) return;
    const d = this.design, el = this.el, plain = d.p === 'natural';
    // (the tiles wear her colors too, once she has some of her own)
    for (const b of el.querySelectorAll('.ss-tile')) {
      const p = patternOf(b.dataset.p), use = p.c && !this.own ? { p: p.id, a: p.c[0], b: p.c[1], f: 'natural' } : { ...d, p: p.id }, key = `${use.p}${use.a}.${use.b}`, on = p.id === d.p;
      if (p.c && b.dataset.is !== key) { drawPreview(b.querySelector('canvas'), use, 128); b.dataset.is = key; }
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
    }
    for (const row of el.querySelectorAll('.ss-colors')) { row.classList.toggle('off', plain); for (const b of row.children) { const on = !plain && +b.dataset.i === d[row.dataset.k]; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); } }
    for (const b of el.querySelectorAll('.ss-chip[data-f]')) { const on = b.dataset.f === d.f; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }
    for (const b of el.querySelectorAll('.ss-chip[data-g]')) b.classList.toggle('on', (b.dataset.g === '1') === this.grown);
    const f = FINISHES.find((x) => x.id === d.f);
    el.querySelector('.ss-line').textContent = plain ? (d.f === 'natural' ? 'Just as nature made her' : `Her own horn · ${f.line.toLowerCase()}`) : `${patternOf(d.p).name} in ${COLORS[d.a].name.toLowerCase()} and ${COLORS[d.b].name.toLowerCase()}`;
  }
  // the button on the title: a small picture of what she wears
  mini() {
    const c = $('shellMini'), n = $('shellName'); if (!c) return;
    n.textContent = patternOf(this.design.p).name; c.parentElement.classList.toggle('plain', this.design.p === 'natural');
    drawPreview(c, this.design, 64);
  }
  // the title's keys while it is up
  key(e) {
    if (!this.open) return false;
    const k = e.code, step = (d) => { const i = PATTERNS.findIndex((p) => p.id === this.design.p); this.el.querySelector(`[data-p="${PATTERNS[(i + d + PATTERNS.length) % PATTERNS.length].id}"]`).click(); };
    if (k === 'Escape' || ((k === 'Enter' || k === 'NumpadEnter') && !(e.target && e.target.tagName === 'BUTTON'))) { e.preventDefault(); this.show(false); }
    else if (k === 'ArrowLeft') step(-1); else if (k === 'ArrowRight') step(1);
    else if (k === 'KeyR' && !e.repeat) this.surprise();
    return true;
  }

  // ---------------------------------------------------------------- the lens and the light, every frame of the title
  update(dt) {
    const G = this.game, P = G.player;
    this.k = damp(this.k, this.open ? 1 : 0, 5, dt);
    if (!this.view) return;
    if (!this.open && this.k < 0.004) { G.rig.override = this.home; this.view = null; this.k = 0; this.stakes(true); return; }
    P.growth = damp(P.growth, this.grown ? 1 : 0, 6, dt); if (P.growth < 0.002) P.growth = 0;
    if (this.open && !this.drag) { this.rest -= dt; this.spin = damp(this.spin, this.rest > 0 ? 0 : 0.42, 2.2, dt); P.yaw += this.spin * dt; }
    // the free part of the window is hers: the middle of it is where she stands
    const box = this.el.querySelector('.ss-box').getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight, low = box.width > W * 0.72;
    const fw = low ? W : box.left, fh = low ? box.top : H, cx = (fw / 2 / W) * 2 - 1, cy = 1 - ((low ? fh / 2 : H / 2) / H) * 2;
    const fov = 34, tan = Math.tan((fov * Math.PI) / 360), size = P.size * (P.displayScale || 1), D = Math.max((size * 0.98) / (tan * (fw / H)), (size * 0.84) / (tan * (fh / H)));
    const a = 0.25, el = this.pitch, dir = _o.set(Math.sin(a) * Math.cos(el), Math.sin(el), Math.cos(a) * Math.cos(el));
    _r.set(dir.z, 0, -dir.x).normalize(); _u.crossVectors(dir, _r);
    _at.copy(P.pos); _at.y += size * 0.1; _at.addScaledVector(_r, -cx * tan * (W / H) * D).addScaledVector(_u, -cy * tan * D);
    const k = this.k, e = k * k * (3 - 2 * k), V = this.view, h = this.home;
    V.look.lerpVectors(h.look, _at, e); V.pos.copy(_at).addScaledVector(dir, D).lerpVectors(h.pos, V.pos, e); V.fov = h.fov + (fov - h.fov) * e;
    if (G.keyLight) { const L = G.keyLight, n = G.keyHome || (G.keyHome = L.position.clone()); _r.copy(P.pos).addScaledVector(dir, size * 2.1); _r.y += size * 1.2; _r.x -= size * 0.9; L.position.lerpVectors(n, _r, e); L.color.copy(COOL).lerp(WARM, e); }
  }
  // (how bright the lamp of the title is: whiter and closer while she is being painted, so the colors are the colors)
  get lamp() { return 2.5 + this.k * (LAMP[0] + LAMP[1] * this.game.player.growth - 2.5); }
}
