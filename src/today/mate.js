// Where the other one is, while the two of them are out in the same sea and no game is on: her name and how far, over her when she is
// in the picture, at its edge with an arrow when she is not. Quiet, and gone when they are side by side. A chirp (1) makes it light up
// over there, from however far: that is how one calls the other.
import * as THREE from 'three';

const _v = new THREE.Vector3(), NEAR = 9, FAR = 16; // closer than this nobody needs telling

export class Mate {
  constructor(today) {
    this.today = today; this.lit = 0; this.a = 0;
    const d = (this.el = document.createElement('div')); d.className = 'mate-pin'; d.innerHTML = '<i></i><span></span>';
    const css = document.createElement('style');
    css.textContent = `.mate-pin { --a: 0rad; position: fixed; left: 0; top: 0; z-index: 11; opacity: 0; pointer-events: none; color: #ffe9b4; will-change: transform; }
.mate-pin i { position: absolute; left: -7px; top: -9px; width: 0; height: 0; border: 7px solid transparent; border-top: 0; border-bottom: 14px solid currentColor; opacity: 0; transform: rotate(var(--a)); } .mate-pin.out i { opacity: 1; }
.mate-pin span { position: absolute; left: 0; top: -30px; transform: translateX(-50%); font-size: 13px; font-weight: 500; white-space: nowrap; text-shadow: 0 1px 7px rgba(0,12,20,0.9); } .mate-pin.out span { top: 13px; }
.mate-pin.lit { filter: drop-shadow(0 0 9px rgba(255,220,140,0.9)); } body.today-quiet .mate-pin, body.photo .mate-pin { visibility: hidden; }`;
    document.head.appendChild(css); (document.getElementById('hud') || document.body).appendChild(d);
  }
  call() { this.lit = 4; }
  // after the lens has moved. (free: no game is on)
  draw(free) {
    const T = this.today, G = T.game, o = T.pair ? G.coop.partner : null, now = performance.now(), dt = Math.min(0.05, (now - (this.at || now)) / 1000); this.at = now; this.lit = Math.max(0, this.lit - dt);
    const on = free && o && o.visible && G.state === 'play' && T.inOuting && !G.paused && !T.endOpen && !(G.photo && G.photo.on) && !(G.album && G.album.isOpen), d = on ? o.pos.distanceTo(G.player.pos) : 0;
    const want = on ? Math.min(1, Math.max(0, (d - NEAR) / (FAR - NEAR))) * (this.lit > 0 ? 1 : 0.62) : 0; this.a += (want - this.a) * Math.min(1, dt * 7);
    const e = this.el; if (this.a < 0.01) { if (this.was) { this.was = false; e.style.opacity = 0; } return; } this.was = true; if (!on) { e.style.opacity = this.a; return; }
    const cam = G.camera, w = innerWidth, h = innerHeight; _v.copy(o.pos); _v.y += o.size * 0.7; _v.project(cam); let x = _v.x, y = _v.y; if (_v.z > 1) { x = x > 0 ? -2 : 2; y = -0.2; }
    // (clear of the compass and the goal above, and of the three bars below)
    const m = Math.max(Math.abs(x) / 0.92, y > 0 ? y / 0.56 : -y / 0.62), out = _v.z > 1 || m > 1; if (out) { const k = 1 / Math.max(m, 1e-3); x *= k; y *= k; if (x > 0.4) y = Math.min(y, -0.05); } // (at the right, under the list and the notes)
    const text = `${o.name || 'Your partner'}  ·  ${Math.round(d)} m`; if (text !== this.text) { this.text = text; e.lastChild.textContent = text; }
    const px = ((x + 1) / 2) * w, half = text.length * 3.7 + 12; e.lastChild.style.marginLeft = `${Math.round(Math.min(w - half, Math.max(half, px)) - px)}px`;
    e.style.transform = `translate(${px.toFixed(1)}px, ${(((1 - y) / 2) * h).toFixed(1)}px)`; e.style.opacity = this.a; e.classList.toggle('out', out); e.classList.toggle('lit', this.lit > 0); if (out) e.style.setProperty('--a', `${Math.atan2(x, y)}rad`);
  }
}
