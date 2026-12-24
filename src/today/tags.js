// Small quiet labels that hang over things in the world (a follower's name, a plot's age).
// A handful of DOM elements, each with a slot of its own, moved by projecting a world point through the camera.
import * as THREE from 'three';

const _v = new THREE.Vector3();

export class Tags {
  constructor(n = 6, cls = '') {
    this.els = [];
    for (let i = 0; i < n; i++) {
      const d = document.createElement('div');
      d.className = 'today-tag ' + cls;
      d.style.opacity = '0';
      document.body.appendChild(d);
      this.els.push({ d, html: '', on: false, used: false });
    }
  }
  begin() { for (const e of this.els) e.used = false; }
  // slot i shows html over pos (html is set only when it changes; alpha 0..1; lift: world units above the point)
  show(i, pos, html, cam, alpha = 1, lift = 0) {
    const e = this.els[i];
    if (!e) return;
    _v.copy(pos); _v.y += lift;
    _v.project(cam);
    if (_v.z > 1 || _v.z < -1 || Math.abs(_v.x) > 1.05 || Math.abs(_v.y) > 1.05) return;
    if (e.html !== html) { e.html = html; e.d.innerHTML = html; }
    e.d.style.opacity = String(Math.max(0, Math.min(1, alpha)));
    e.d.style.transform = `translate(${((_v.x + 1) / 2) * innerWidth}px, ${((1 - _v.y) / 2) * innerHeight}px) translate(-50%, -100%)`;
    e.on = true; e.used = true;
  }
  end() { for (const e of this.els) if (e.on && !e.used) { e.on = false; e.d.style.opacity = '0'; } }
  hide() { this.begin(); this.end(); }
}
