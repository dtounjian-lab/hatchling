// The three signs: tall, round, shiny. Little drawings, twice: over his head while he has a hat on (in the water, facing
// whoever looks) and on the screen, where they keep what he has told so far.
//   gold      he wants that        struck out   he does not        faint   nobody has asked him yet
import * as THREE from 'three';

export const TRAITS = ['tall', 'round', 'shiny'];
const DRAW = {
  tall: '<path d="M4 27h24"/><path d="M10 27V5h12v22"/><path d="M10 21h12" opacity=".55"/>',
  round: '<circle cx="16" cy="16" r="10.500"/><path d="M9.500 15a7 7 0 0 1 5-5.500" opacity=".55"/>',
  shiny: '<path d="M16 3c1.200 8.500 4.500 11.800 13 13-8.500 1.200-11.800 4.500-13 13-1.200-8.500-4.500-11.800-13-13 8.500-1.200 11.800-4.500 13-13z"/>',
};
export const sign = (k, cls = '') => `<svg class="octopus-sign ${cls}" viewBox="0 0 32 32" aria-hidden="true">${DRAW[k]}<path class="octopus-no" d="M5 27 27 5"/></svg>`;
// what a hat has, drawn behind its name
export const signsOf = (d) => TRAITS.filter((k) => d[k]).map((k) => sign(k)).join('');

const CSS = `
.octopus-sign { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; vertical-align: -5px; margin-left: 5px; }
.octopus-no { opacity: 0; }
.play-key .octopus-sign { width: 19px; height: 19px; color: #cfe9ee; vertical-align: -4px; margin-left: 7px; }
.octopus-told { --skin: #96512f; position: absolute; left: 50%; top: 70px; transform: translateX(-50%); display: flex; align-items: center; gap: 13px; padding: 8px 18px; border-radius: 999px; color: rgba(255,255,255,0.5); background: rgba(5,24,33,0.5); box-shadow: inset 0 0 0 1.5px var(--skin), 0 0 22px -4px var(--skin); opacity: 0; transition: opacity 0.4s, box-shadow 0.7s; pointer-events: none; }
.octopus-told.show { opacity: 1; }
.octopus-told span { font-size: 14px; color: rgba(255,255,255,0.86); margin-right: 1px; }
.octopus-told em { display: flex; align-items: center; gap: 6px; font-style: normal; transition: color 0.3s; } .octopus-told b { font-size: 13px; font-weight: 500; }
.octopus-told .octopus-sign { width: 25px; height: 25px; margin: 0; }
.octopus-told .octopus-sign path, .octopus-told .octopus-sign circle { transition: opacity 0.3s; }
.octopus-told .yes { color: #ffd66b; filter: drop-shadow(0 0 7px rgba(255,200,80,0.65)); }
.octopus-told .not { color: rgba(255,255,255,0.62); } .octopus-told .not .octopus-no { opacity: 1; stroke: #ff8f7a; stroke-width: 3; }
.octopus-told .yes, .octopus-told .not { animation: octopus-told 0.42s cubic-bezier(0.2, 1.8, 0.4, 1); }
@keyframes octopus-told { 0% { transform: scale(0.6); } 55% { transform: scale(1.14); } 100% { transform: scale(1); } }`; // (any bigger and a word that pops lies on the next sign)

export class ToldPill {
  constructor() {
    if (!document.getElementById('octopus-css')) { const s = document.createElement('style'); s.id = 'octopus-css'; s.textContent = CSS; document.head.appendChild(s); }
    this.el = document.createElement('div'); this.el.className = 'octopus-told'; this.el.innerHTML = `<span>Is it</span>${TRAITS.map((k) => `<em>${sign(k)}<b>${k}?</b></em>`).join('')}`;
    (document.getElementById('hud') || document.body).appendChild(this.el); this.now = [0, 0, 0];
  }
  show(on) { this.el.classList.toggle('show', on); }
  set(i, v) { if (this.now[i] === v) return; this.now[i] = v; const e = this.el.children[i + 1]; e.className = v > 0 ? 'yes' : v < 0 ? 'not' : ''; e.lastChild.textContent = v > 0 ? TRAITS[i] : v < 0 ? `not ${TRAITS[i]}` : `${TRAITS[i]}?`; }
  skin(c) { if (c !== this.c) { this.c = c; this.el.style.setProperty('--skin', c); } }
}

// the same three over his head: one mesh, always turned to the lens
export class SignLights {
  constructor(scene) {
    const g = new THREE.BufferGeometry(), p = [], c = [], n = [], ix = [];
    for (let i = 0; i < 3; i++) { for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { p.push(0, 0, 0); c.push(x, y); n.push(i); } ix.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aC', new THREE.Float32BufferAttribute(c, 2)); g.setAttribute('aN', new THREE.Float32BufferAttribute(n, 1)); g.setIndex(ix);
    this.u = { uOn: { value: new THREE.Vector3() }, uYes: { value: new THREE.Vector3() }, uPop: { value: new THREE.Vector3() }, uX: { value: new THREE.Vector3() } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false,
      vertexShader: /* glsl */ `attribute vec2 aC; attribute float aN; uniform vec3 uOn, uYes, uPop, uX; varying vec2 vC; varying float vN, vOn, vYes;
        void main(){ int i = int(aN + 0.5); vC = aC * 1.5; vN = aN; vOn = uOn[i]; vYes = uYes[i];
          vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); float k = (0.4 + 0.22 * uPop[i]) * smoothstep(0.0, 0.3, vOn) * clamp(-mv.z / 11.0, 1.0, 2.2);
          mv.xy += vec2(uX[i] * clamp(-mv.z / 11.0, 1.0, 2.2), 0.0) + aC * 1.5 * k; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */ `varying vec2 vC; varying float vN, vOn, vYes;
        float box(vec2 p, vec2 b){ vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
        float seg(vec2 p, vec2 a, vec2 b){ vec2 q = p - a, r = b - a; return length(q - r * clamp(dot(q, r) / dot(r, r), 0.0, 1.0)); }
        void main(){
          vec2 p = vC; float d;
          if (vN < 0.5) d = min(abs(box(p - vec2(0.0, 0.05), vec2(0.42, 0.75))), seg(p, vec2(-0.85, -0.72), vec2(0.85, -0.72)));
          else if (vN < 1.5) d = abs(length(p) - 0.74);
          else { vec2 q = abs(p); d = abs(pow(pow(q.x, 0.62) + pow(q.y, 0.62), 1.0 / 0.62) - 0.95) * 0.55; }
          float line = smoothstep(0.13, 0.07, d), glow = exp(-d * 5.0) * smoothstep(1.5, 1.1, max(abs(p.x), abs(p.y)));
          float cut = (1.0 - vYes) * smoothstep(0.15, 0.09, seg(p, vec2(-0.8, -0.8), vec2(0.8, 0.8)));
          vec3 col = mix(vec3(0.86, 0.95, 0.97), vec3(1.0, 0.76, 0.28), vYes); col = mix(col, vec3(1.0, 0.42, 0.32), cut);
          float a = max(max(line * mix(0.75, 1.0, vYes), cut), glow * mix(0.12, 0.5, vYes)) * smoothstep(0.0, 0.4, vOn);
          if (a < 0.004) discard; gl_FragColor = vec4(col * (1.0 + 0.25 * vYes), a);
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 8; this.mesh.name = 'octopus:signs'; scene.add(this.mesh);
    this.t = [9, 9, 9]; this.life = 0;
  }
  clear() { this.life = 0; this.u.uOn.value.set(0, 0, 0); this.mesh.visible = false; this.lay([]); }
  // only the signs this hat has, side by side
  lay(which) { this.u.uOn.value.set(0, 0, 0); which.forEach((i, k) => this.u.uX.value.setComponent(i, (k - (which.length - 1) / 2) * 1.35)); }
  light(i, yes) { this.t[i] = 0; this.life = 3.4; this.u.uYes.value.setComponent(i, yes ? 1 : 0); this.mesh.visible = true; }
  update(dt, at) {
    if (!this.mesh.visible) return; this.life -= dt; this.mesh.position.copy(at);
    for (let i = 0; i < 3; i++) { this.t[i] += dt; const o = this.u.uOn.value.getComponent(i), lit = this.t[i] < 3.4; this.u.uOn.value.setComponent(i, lit ? Math.min(1, o + dt * 7) : Math.max(0, o - dt * 3)); this.u.uPop.value.setComponent(i, Math.exp(-this.t[i] * 7) * Math.cos(this.t[i] * 14)); }
    if (this.life < -0.5) this.mesh.visible = false;
  }
}
