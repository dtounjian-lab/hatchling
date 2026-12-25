// The end of a round at the tooth beds: a diver's writing slate on the sand, somebody's hand traced on it in pencil and an inch rule
// along its edge, and on it the two teeth to scale, one after the other, the smaller one first. Each turns once in the light before it comes
// down. The big one comes down hard enough to make the small one hop.
import * as THREE from 'three';
import { std } from '../core/shared.js';
import { clamp, lerp, smoothstep, mulberry32, TAU } from '../core/util.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TEETH as K } from './tune.js';

const INCH = 0.34, W = 14, D = 8.8, TH = 0.16; // (units to an inch, and the slate in inches)
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler(), _v = new THREE.Vector3();

function drawSlate() {
  const c = document.createElement('canvas'), P = 80, w = (c.width = W * P), h = (c.height = Math.round(D * P)), x = c.getContext('2d'), r = mulberry32(12);
  x.fillStyle = '#d9d8cd'; x.fillRect(0, 0, w, h);
  // scuffs, and older notes rubbed out
  for (let i = 0; i < 90; i++) { x.strokeStyle = `rgba(${r() < 0.5 ? '120,118,106' : '255,255,250'},${0.05 + r() * 0.1})`; x.lineWidth = 1 + r() * 2; const a = r() * TAU, l = 20 + r() * 150, u = r() * w, v = r() * h; x.beginPath(); x.moveTo(u, v); x.quadraticCurveTo(u + Math.cos(a) * l * 0.5 + r() * 9, v + Math.sin(a) * l * 0.5, u + Math.cos(a) * l, v + Math.sin(a) * l); x.stroke(); }
  for (let i = 0; i < 7; i++) { const u = r() * w, v = r() * h, g = x.createRadialGradient(u, v, 0, u, v, 90 + r() * 120); g.addColorStop(0, 'rgba(96,98,92,0.13)'); g.addColorStop(1, 'rgba(96,98,92,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h); }
  // the hand: fingers and palm as fat strokes, once in pencil and once a little thinner in the color of the slate, so only the outline is left
  const hand = document.createElement('canvas'); hand.width = w; hand.height = h; const y = hand.getContext('2d'); y.beginPath(); y.rect(0, 0, w, h - P * 0.8); y.clip(); y.translate(w / 2, h * 0.93); y.scale(P, P); y.lineCap = y.lineJoin = 'round';
  const fingers = [[[-1.0, -3.7], [-1.42, -5.2], [-1.62, -6.35], 0.66], [[-0.3, -3.9], [-0.42, -5.6], [-0.46, -7.0], 0.7], [[0.42, -3.85], [0.56, -5.4], [0.66, -6.65], 0.68], [[1.05, -3.5], [1.45, -4.6], [1.74, -5.5], 0.58], [[-1.0, -1.7], [-2.0, -2.75], [-2.62, -3.85], 0.78]];
  const shape = (grow, col) => { y.strokeStyle = y.fillStyle = col; for (const [a, b, e, t] of fingers) { y.lineWidth = t + grow; y.beginPath(); y.moveTo(a[0], a[1]); y.quadraticCurveTo(b[0], b[1], e[0], e[1]); y.stroke(); } y.lineWidth = 0.7 + grow; y.beginPath(); y.moveTo(-0.85, 0.6); y.lineTo(-0.95, -0.7); y.quadraticCurveTo(-1.2, -2.2, -1.02, -3.5); y.lineTo(0, -3.8); y.lineTo(1.02, -3.4); y.quadraticCurveTo(1.15, -1.9, 0.9, -0.7); y.lineTo(0.85, 0.6); y.closePath(); y.stroke(); y.fill(); };
  shape(0.12, '#26292c'); y.globalCompositeOperation = 'destination-out'; shape(0, '#000'); y.globalCompositeOperation = 'source-over';
  // (nails and creases, put in afterwards by somebody who was waiting for the boat)
  y.strokeStyle = '#3a3d40'; y.globalAlpha = 0.55; y.lineWidth = 0.04; for (const [a, , e, t] of fingers) { const dx = e[0] - a[0], dy = e[1] - a[1], l = Math.hypot(dx, dy), ux = dx / l, uy = dy / l; for (const f of [0.5, 0.56]) { const cx = a[0] + dx * f, cy = a[1] + dy * f; y.beginPath(); y.moveTo(cx - uy * t * 0.24, cy + ux * t * 0.24); y.quadraticCurveTo(cx + ux * 0.05, cy + uy * 0.05, cx + uy * t * 0.24, cy - ux * t * 0.24); y.stroke(); } } y.globalAlpha = 1;
  // (traced twice, as one does when the first line was not good enough)
  x.globalAlpha = 0.85; x.drawImage(hand, 0, 0); x.globalAlpha = 0.28; x.drawImage(hand, 5, -4); x.globalAlpha = 1;
  // the rule
  x.strokeStyle = x.fillStyle = '#2b2e31'; x.textAlign = 'center'; x.textBaseline = 'alphabetic';
  for (let i = 0; i <= (W - 1) * 8; i++) { const u = P * 0.5 + (i * P) / 8, l = i % 8 === 0 ? 30 : i % 4 === 0 ? 20 : i % 2 === 0 ? 13 : 8; x.lineWidth = i % 8 === 0 ? 3 : 1.6; x.beginPath(); x.moveTo(u, h); x.lineTo(u, h - l); x.stroke(); if (i % 8 === 0 && i && i < (W - 1) * 8) { x.font = '600 23px Georgia, serif'; x.fillText(String(i / 8), u, h - 37); } }
  x.font = 'italic 22px Georgia, serif'; x.textAlign = 'left'; x.fillText('inches', P * 0.5 + 8, h - 37);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export class ToothShow {
  constructor(game, pool) {
    this.game = game; this.pool = pool; const w = W * INCH, d = D * INCH, R = 0.16, sh = new THREE.Shape(), a = w / 2, b = d / 2;
    sh.moveTo(-a + R, -b); sh.lineTo(a - R, -b); sh.absarc(a - R, -b + R, R, -Math.PI / 2, 0); sh.lineTo(a, b - R); sh.absarc(a - R, b - R, R, 0, Math.PI / 2); sh.lineTo(-a + R, b); sh.absarc(-a + R, b - R, R, Math.PI / 2, Math.PI); sh.lineTo(-a, -b + R); sh.absarc(-a + R, -b + R, R, Math.PI, Math.PI * 1.5);
    const g = new THREE.ExtrudeGeometry(sh, { depth: TH - 0.05, bevelEnabled: true, bevelSize: 0.035, bevelThickness: 0.025, bevelSegments: 2, curveSegments: 6 }), p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, clamp(p.getX(i) / w + 0.5, 0.004, 0.996), clamp(p.getY(i) / d + 0.5, 0.004, 0.996));
    g.translate(0, 0, 0.025); g.rotateX(-Math.PI / 2);
    this.group = new THREE.Group(); this.group.name = 'teeth:slate'; this.group.visible = false; this.group.rotation.order = 'YXZ';
    const mat = std({ color: 0xb9b6a8, map: drawSlate(), roughness: 0.8, metalness: 0 }, { key: 'teethSlate', caustics: 0.2 });
    const m = new THREE.Mesh(g, mat); m.name = 'teeth:slateTop'; m.receiveShadow = true; m.castShadow = true; m.userData.shadowDone = true; m.userData.shadowCast = 1; this.group.add(m);
    // the pencil it was drawn with, on its string
    const wood = new THREE.CylinderGeometry(0.045, 0.045, 1.5, 6), tip = new THREE.ConeGeometry(0.045, 0.16, 6); tip.translate(0, 0.83, 0); const pen = mergeGeometries([wood, tip]); pen.rotateZ(Math.PI / 2); pen.rotateY(0.5); pen.translate(w * 0.5 + 0.75, 0.0, d * 0.22);
    const pm = new THREE.Mesh(pen, std({ color: 0xc58a22, roughness: 0.5 }, { key: 'teethPencil', caustics: 0.5 })); pm.name = 'teeth:pencil'; pm.receiveShadow = true; pm.userData.shadowDone = true; this.group.add(pm);
    game.scene.add(this.group); this.on = false; this.list = []; this.hop = 0; this.jolt = 0;
    this.tags = [0, 1].map(() => { const e = document.createElement('div'); e.className = 'teeth-tag'; e.innerHTML = '<b></b><i></i><span></span>'; (document.getElementById('hud') || document.body).appendChild(e); return e; });
    this.cam = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 39, lambda: 60, follow: 60 };
  }
  // put the slate down at x, y, z with the lens on the side `yaw`. list: [{ k, inch, tint, name, color, kind } or { none, name, color }], first on the left
  open(x, y, z, yaw, list) {
    this.at = _v.set(x, y, z).clone(); this.yaw = yaw; this.group.position.set(x, y, z); this.group.rotation.set(0.1, yaw, 0); this.group.visible = true; this.group.updateMatrixWorld(true); this.on = true; this.e = 0; this.hop = -9; this.jolt = 0; this.r = mulberry32(5);
    // (the smaller first, whoever has it, and it lies on the left)
    this.list = list; const two = list.length > 1; list.forEach((o, i) => { o.x = two ? (i ? 1 : -1) * 4.75 * INCH : 4.75 * INCH; o.from = K.show[two ? i + 1 : 2]; o.turn = K.turn[two && !i ? 0 : 1]; o.down = o.from + o.turn + 0.22; o.landed = false; const e = this.tags[i], q = e.children; e.className = 'teeth-tag'; e.style.setProperty('--c', o.color); q[0].textContent = o.name; q[1].textContent = o.none ? 'Nothing' : `${o.size} in`; q[2].textContent = o.none ? 'Not one tooth' : o.kind; });
    for (let i = list.length; i < 2; i++) this.tags[i].className = 'teeth-tag';
  }
  close() { this.on = false; this.group.visible = false; for (const e of this.tags) e.className = 'teeth-tag'; }
  // sound(kind, k): 'turn' | 'land' | 'none'. Puts the teeth into the pool: the caller has begun it and will end it
  update(dt, sound) {
    if (!this.on) return; const e = (this.e += dt), G = this.game, C = this.cam; this.jolt = Math.max(0, this.jolt - dt * 3.4);
    const far = lerp(7.6, 6.3, smoothstep(0, K.show[0] + 0.5, e)) - 0.35 * smoothstep(K.show[1], K.show[2] + 2.4, e), up = lerp(6.4, 4.6, smoothstep(0, K.show[0] + 0.4, e)), s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    C.pos.set(this.at.x + s * far * 0.72, this.at.y + up, this.at.z + c * far * 0.72); C.look.set(this.at.x - s * 0.55, this.at.y + 0.25 - this.jolt * 0.05, this.at.z - c * 0.55);
    this.group.position.y = this.at.y + 0.05 * this.jolt * Math.sin(this.jolt * 20); this.group.updateMatrixWorld(true);
    this.list.forEach((o, i) => {
      const u = e - o.from, tag = this.tags[i]; if (u < 0) return;
      if (o.none) { if (!o.landed) { o.landed = true; tag.classList.add('on'); sound('none', 0, this.world(o.x, 0.2)); } return; }
      const L = o.inch * INCH, fall = clamp((u - o.turn) / 0.22, 0, 1), air = u < o.turn;
      if (!o.said) { o.said = true; sound('turn', o.inch); }
      // it stands on its root in front of the lens and goes round once, then it falls flat
      const ang = air ? -1.5 + (1.5 + TAU) * (1 - (1 - u / o.turn) ** 1.8) : TAU, lay = fall * fall, y0 = 1.35 + L * 0.25;
      _e.set(lerp(1.05, 0, lay), ang + (1 - lay) * 0.0, 0, 'XYZ'); _q.setFromEuler(_e); let y = lerp(y0, TH + 0.055 * L, lay), z = lerp(0.1, -0.1, lay);
      if (!i && this.list.length > 1 && this.hop > -5) { const h = e - this.hop, T = this.hopT; if (h < T) { const a = h / T; y += 4 * a * (1 - a) * this.hopH; _q.multiply(new THREE.Quaternion().setFromEuler(_e.set(a * TAU, 0, a * 0.5))); } }
      if (fall >= 1 && !o.landed) { o.landed = true; tag.classList.add('on'); this.jolt = clamp(o.inch / 3, 0.15, 1.6); sound('land', o.inch, this.world(o.x, 0.2)); if (i) { this.hop = e; this.hopH = clamp(o.inch * 0.16, 0.12, 0.8); this.hopT = 0.28 + this.hopH * 0.42; } }
      const grow = smoothstep(0, 0.18, u); _m.compose(_p.set(o.x, y, z), _q, _s.setScalar(Math.max(0.01, L * grow))); _m.premultiply(this.group.matrixWorld); this.pool.put(o.k, _m, o.tint, 0.1, 1.55);
    });
    if (G.rig.override !== C) { G.rig.override = C; G.rig.blend = 1; G.rig.pos.copy(C.pos); G.rig.look.copy(C.look); G.rig.fov = C.fov; G.rig.roll = 0; } G.rig.blend = 1;
    this.list.forEach((o, i) => { const v = this.world(o.x, TH, 0.26 + 0.14 * o.inch * INCH).project(G.camera); this.tags[i].style.transform = `translate(${(((v.x + 1) / 2) * innerWidth).toFixed(1)}px, ${(((1 - v.y) / 2) * innerHeight).toFixed(1)}px) translate(-50%, 0)`; });
  }
  world(x, y, z = 0) { return _v.set(x, y, z).applyMatrix4(this.group.matrixWorld); }
  // where each of the two looks on from: behind the slate, a head's width apart. i: 0 the left one, n: how many
  seat(i, n, out) { const s = Math.sin(this.yaw), c = Math.cos(this.yaw), x = n > 1 ? (i ? 1.75 : -1.75) : -1.5, z = -2.75; return out.set(this.at.x + c * x + s * z, this.at.y + 1.05, this.at.z - s * x + c * z); }
}
