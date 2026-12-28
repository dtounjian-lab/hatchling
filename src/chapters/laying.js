// The nest itself: she digs with her hind flippers, one and then the other, she pushes and breathes and lays, one egg drawn for each egg counted,
// and she covers it. Beside the hole stands why there are so many (play/clutch.js), one reason after another while they fall, and under them the
// number as it grows. Space held does all of it; whoever presses in time with her is quicker. Run by chapters/nesting.js, which keeps the
// stages' names (dig, lay, cover) and what comes after. The hole is world/nestKit.js, the numbers are TUNE.laying
import * as THREE from 'three';
import { groundHeight } from '../world/terrain.js';
import { clamp, damp, lerp, rand, smoothstep } from '../core/util.js';
import { BASE } from '../play/clutch.js';
import { TUNE } from '../tuning.js';

const T = TUNE.laying, _v = new THREE.Vector3(), _w = new THREE.Vector3();
const sign = (n) => (n > 0 ? `+${n}` : `\u2212${-n}`);

export class Laying {
  constructor(chapter) { this.C = chapter; this.game = chapter.game; this.kit = this.game.parts.patrol.kit; this.on = false; }

  // f: which way she faces (0 to the dunes), side: the side the lens stands on (1 or -1)
  begin(f, side) {
    const G = this.game, P = G.player, S = P.size; this.on = true; document.body.classList.add('laying');
    this.f = f.clone(); this.side = new THREE.Vector3(f.z, 0, -f.x).multiplyScalar(side); this.s = side;
    this.hole = P.pos.clone().addScaledVector(f, -S * T.behind); this.hole.y = groundHeight(this.hole.x, this.hole.z);
    this.kit.place({ pos: this.hole, yaw: Math.atan2(f.x, f.z) }); G.eggs.clear();
    this.C.say('hole', { x: +this.hole.x.toFixed(2), z: +this.hole.z.toFixed(2) });
    this.slow = this.C.site && this.C.site.id === 'oats' ? T.roots : 1;
    this.t = 0; this.scoop = 0; this.scooped = -1; this.beat = 0; this.push = 0; this.breath = 0; this.told = 0; this.near = 0; this.wasHeld = false; this.dropT = 0; this.shotT = 0; this.shot = 'hole'; this.shotWas = ''; this.pat = -1;
    G.rig.override = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 48, follow: 1.6, lambda: 1.3 }; this.frame(0, true);
  }
  end() { if (!this.on) return; this.on = false; document.body.classList.remove('laying'); if (this.el) { const e = this.el; this.el = null; e.classList.remove('on'); setTimeout(() => e.remove(), 900); } this.kit.tear.visible = false; }

  // ---- pictures: down into the hole from over her tail, and two more that come by themselves while she lays
  frame(dt, at) {
    const G = this.game, P = G.player, o = G.rig.override, S = P.size, H = this.hole, f = this.f, s = this.side; if (!o) return;
    const y = this.kit.pos.y || H.y, L = this.C.stage === 'lay', back = this.C.stage === 'cover' ? 0.35 : 0;
    if (this.shot === 'face') { o.pos.copy(P.pos).addScaledVector(f, S * 1.28).addScaledVector(s, S * 0.62); o.pos.y = groundHeight(o.pos.x, o.pos.z) + S * 0.24; o.look.copy(P.pos).addScaledVector(f, S * 0.52); o.look.y += S * 0.05; o.fov = 34; o.follow = 2.4; }
    else if (this.shot === 'watch') { const V = this.C.watcher; o.pos.copy(P.pos).addScaledVector(f, S * 0.95).addScaledVector(s, S * 1.0); o.pos.y = groundHeight(o.pos.x, o.pos.z) + S * 0.5; _v.copy(V).setY(V.y + 1.2); o.look.copy(o.pos).lerp(_v, 0.6); o.fov = 40; o.follow = 2.4; }
    else {
      // (as the heap rises the lens comes a little lower and nearer to it)
      const k = L ? this.C.eggCount / Math.max(1, this.C.count) : 0, far = lerp(1.62, 1.4, k) + back, up = lerp(2.15, 1.9, k) + back * 0.6;
      o.pos.copy(H).addScaledVector(f, -far).addScaledVector(s, 0.62); o.pos.y = y + up; o.look.copy(H).addScaledVector(f, 0.42); o.look.y = y - 0.02; o.fov = 50; o.follow = 1.8;
    }
    if (at) { /* (the rig glides there from wherever it is) */ }
    // (to her face and back it is a cut: on its way there the lens went so close over her back that a whole picture was nothing but shell)
    if (this.shotWas && this.shotWas !== this.shot) { G.rig.pos.copy(o.pos); G.rig.look.copy(o.look); G.rig.fov = o.fov; } this.shotWas = this.shot;
  }

  // ---- her hind flippers: s (1 right, -1 left), down (into the hole), out (thrown to the side), curl
  hind(side, down, out, curl = 0) { const m = this.game.player.model, r = side > 0 ? m.rfR.rotation : m.rfL.rotation; r.set(curl, side * lerp(1.42, 0.45, out), side * lerp(0.05, down >= 0 ? -1.0 : 0.6, Math.abs(down))); }

  update(dt, held, tap) {
    if (!this.on) return; const G = this.game, C = this.C, P = G.player, K = this.kit; this.t += dt;
    if (C.stage === 'dig') this.dig(dt, held, tap); else if (C.stage === 'lay') this.lay(dt, held, tap); else if (C.stage === 'cover') this.close(dt, held, tap);
    K.update(dt); this.frame(dt); this.list();
    G.ui.hold(C.prog);
  }

  // left, right, left: down into it, a cup of sand, and out to the side with it
  dig(dt, held, tap) {
    const G = this.game, C = this.C, P = G.player;
    if (tap && this.t - this.beat > 0.22) { this.near = Math.min(1, this.near + 0.5); this.beat = this.t; }
    this.near = Math.max(0, this.near - dt * 1.1); const go = held || this.near > 0 ? 1 + this.near : 0;
    C.prog = Math.min(1, C.prog + (dt * go) / (T.dig * this.slow));
    this.scoop += (dt * go) / T.scoop; const n = Math.floor(this.scoop), q = this.scoop - n, s = n & 1 ? 1 : -1;
    // (down 0 to .4, a cup of it .4 to .55, up and out .55 to .8, and back)
    const down = smoothstep(0, 0.36, q) * (1 - smoothstep(0.52, 0.68, q)), out = smoothstep(0.56, 0.74, q) * (1 - smoothstep(0.84, 1, q)), up = smoothstep(0.55, 0.7, q) * (1 - smoothstep(0.8, 1, q));
    this.hind(s, down - up * 0.8, out, 0.7 * smoothstep(0.3, 0.5, q) * (1 - smoothstep(0.7, 0.85, q))); this.hind(-s, -0.05, 0.12);
    P.model.body.rotation.z += s * 0.05 * down; P.model.body.position.y -= 0.02 * down;
    if (q > 0.62 && this.scooped !== n) {
      this.scooped = n; const k = C.prog, lip = _v.copy(this.hole).addScaledVector(this.side, s * this.s * 0.3); lip.y = this.kit.pos.y + 0.12;
      G.audio.dig(); this.throwSand(lip, s * this.s, 1);
      // her own hollow first: she lies in it, and the hole is behind it
      if (G.tracks && G.tracks.pit && n < 5) G.tracks.pit(P.pos.x + this.f.x * 0.25, P.pos.z + this.f.z * 0.25, P.size * 0.62, 0.16 + 0.05 * n, 0.5);
      if (k > 0.55 && Math.random() < 0.5) G.audio.noiseHit && G.audio.ready && G.audio.noiseHit(G.audio.now + 0.18, 0.3, 'lowpass', 500, 160, 0.14, 0.8);
    }
    this.kit.setDig(damp(this.kit.dug, C.prog, 9, dt));
    if (C.prog >= 1) { this.kit.setDig(1); C.prog = 0; C.stage = 'lay'; this.breath = -0.9; this.push = 0; this.quota = 0; G.ui.setObjective('Lay the next generation'); P.model.setGlow(0.9); this.asks(); }
  }
  throwSand(at, side, k) { const X = this.game.particles.sand, d = _w.copy(this.side).multiplyScalar(side); for (let i = 0; i < 26 * k; i++) X.spawn(at.x + rand(-0.12, 0.12), at.y + rand(-0.05, 0.1), at.z + rand(-0.12, 0.12), d.x * rand(0.8, 3.4) - this.f.x * rand(-0.2, 1.2), rand(1.1, 3), d.z * rand(0.8, 3.4) - this.f.z * rand(-0.2, 1.2), rand(0.5, 1), rand(0.05, 0.12)); }

  // She pushes, and she breathes. A dozen times or so; they fall one after another while Space is down
  lay(dt, held, tap) {
    const G = this.game, C = this.C, P = G.player, was = this.breath; const per = T.push + T.rest;
    this.breath += dt; const q = this.breath;
    if (was < 0 && q >= 0) this.quota = Math.ceil((C.count / T.pushes) * (held && !this.wasHeld ? T.timed : 1));
    // (pressed as she begins to push: a few more this time)
    if (tap && q > -0.25 && q < 0.35 && this.quota) { this.quota = Math.ceil((C.count / T.pushes) * T.timed); G.audio.note(Math.min(9, this.push % 5), 0.12); }
    this.wasHeld = held;
    const rest = q >= T.push, on = q >= 0 && !rest, k = on ? Math.sin((q / T.push) * Math.PI) : 0;
    if (on && held && this.quota > 0 && C.eggCount < C.count) {
      this.dropT -= dt; const gap = (T.push - 0.25) / Math.max(1, Math.ceil(C.count / T.pushes) * T.timed);
      while (this.dropT <= 0 && this.quota > 0 && C.eggCount < C.count) {
        this.dropT += gap; this.quota--; _v.copy(P.pos).addScaledVector(this.f, -P.size * 0.53); _v.y = this.kit.pos.y + 0.2; _v.x += rand(-0.025, 0.025); _v.z += rand(-0.025, 0.025);
        this.kit.layEgg(C.eggCount, _v); C.eggCount++; if (C.eggCount % 3 === 0) G.audio.egg();
      }
    } else this.dropT = 0;
    const late = rest && !(q >= per && (held || this.near > 0)); // (not in the frame in which the next push begins: that was one single picture of her face)
    if (q >= per) { if (held || this.near > 0) { this.breath = 0; this.push++; this.quota = Math.ceil(C.count / T.pushes); } else this.breath = T.push + 0.2; if (held) this.sigh(); }
    // her hind flippers curl up at the sides as she pushes, and sink again; her whole back rises and falls with it
    this.curl = damp(this.curl || 0, k, 6, dt); this.hind(1, -0.12 - 0.42 * this.curl, 0.32 + 0.2 * this.curl, -0.35 * this.curl); this.hind(-1, -0.12 - 0.42 * this.curl, 0.32 + 0.2 * this.curl, -0.35 * this.curl);
    const b = P.model.body, calm = on ? 0 : Math.sin(clamp((q - T.push) / T.rest, 0, 1) * Math.PI); b.position.y += 0.012 * this.curl + 0.01 * calm - (this.shot === 'face' ? 0.04 : 0); b.rotation.x += 0.035 * this.curl; /* (seen from so low down she has to lie on the sand, not over it) */ P.model.headPivot.rotation.x += 0.1 * calm - 0.12 * this.curl;
    // two pictures by themselves: her face, and whoever watches from far behind her
    const look = late && this.push === T.face ? 'face' : this.push === T.face + 1 ? 'face' : (this.push === T.far || (late && this.push === T.far - 1)) && C.watcher ? 'watch' : 'hole';
    if (look !== this.shot) this.shot = look; this.shotT = look === 'hole' ? 0 : this.shotT + dt; this.weep(look === 'face' ? this.shotT : -1);
    C.prog = C.eggCount / C.count; this.asks();
    if (C.eggCount >= C.count && !this.kit.fall.length) { this.done = (this.done || 0) + dt; this.shot = 'hole'; if (this.done > 1.6) { this.done = 0; this.weep(-1); C.prog = 0; C.stage = 'cover'; C.laid(); G.ui.setObjective('Cover and hide the nest'); this.asks(); } }
  }
  sigh() { const A = this.game.audio; if (A.ready) { A.noiseHit(A.now + 0.1, 0.8, 'bandpass', 420, 240, 0.1, 0.8); A.noiseHit(A.now + 0.5, 0.7, 'lowpass', 300, 160, 0.08, 0.7); } }
  // (the salt of the sea leaves her at the eyes: it looks as if she wept)
  weep(t) {
    const P = this.game.player, m = this.kit.tear, e = P.model.eyeSpec; if (!(t > 0) || !e) { m.visible = false; return; }
    const s = this.s > 0 ? -1 : 1, k = clamp((t - 0.7) / 2.4, 0, 1), r = e[3]; m.visible = t > 0.5;
    if (m.parent !== P.model.head) P.model.head.add(m);
    m.position.set(s * (e[0] + r * 0.62), e[1] - r * 0.75 - k * k * 0.62, e[2] + r * 0.25 - k * 0.05); const q = 0.055 * smoothstep(0.4, 1.1, t) * (1 - smoothstep(0.92, 1, k)); m.scale.set(q * 0.9, q * (1.25 + k), q * 0.9);
  }

  // four sweeps, and it is gone
  close(dt, held, tap) {
    const G = this.game, C = this.C, P = G.player;
    if (tap && this.t - this.beat > 0.22) { this.near = Math.min(1, this.near + 0.5); this.beat = this.t; } this.near = Math.max(0, this.near - dt * 1.1);
    const go = held || this.near > 0 ? 1 + this.near : 0; C.prog = Math.min(1, C.prog + (dt * go) / T.cover);
    const w = C.prog * 4, n = Math.floor(w), q = w - n, inn = smoothstep(0.1, 0.6, q) * (1 - smoothstep(0.75, 1, q));
    this.hind(1, 0.25 * inn - 0.1, 0.75 - 0.75 * inn); this.hind(-1, 0.25 * inn - 0.1, 0.75 - 0.75 * inn); P.model.body.rotation.z += 0.05 * Math.sin(w * Math.PI) * go * 0.5;
    if (go && q > 0.35 && this.pat !== n) { this.pat = n; G.audio.dig(); for (const s of [1, -1]) { _v.copy(this.hole).addScaledVector(this.side, s * 0.75); _v.y = this.kit.pos.y + 0.1; this.throwSand(_v, -s, 0.7); } }
    this.kit.setCover(C.prog); if (C.prog > 0.72) G.eggs.clear(); this.asks();
    if (C.prog >= 1) this.finish();
  }
  // it is closed, and she is done with it. (Also when somebody else could not wait: chapters/nesting.js, ownNest)
  finish() { const G = this.game; this.kit.setDig(1); this.kit.setCover(1); this.kit.flask.visible = false; G.eggs.clear(); this.weep(-1); this.end(); this.C.shut(); G.ui.prompt(''); G.ui.hold(null); G.player.digging = false; }
  asks() { const s = this.C.stage, w = s === 'dig' ? 'Hold Space to dig' : s === 'lay' ? 'Hold Space to lay your eggs' : 'Hold Space to cover the nest'; if (w !== this.word) { this.word = w; this.game.ui.prompt(w); } }

  // ---- why there are so many: beside the hole, while they fall
  list() {
    const G = this.game, C = this.C; if (C.stage === 'dig') return;
    if (!this.el) {
      const e = (this.el = document.createElement('div')); e.className = 'nest-why'; const row = (say, n) => { const d = document.createElement('p'), a = document.createElement('span'), b = document.createElement('b'); a.textContent = say; b.textContent = n; d.append(a, b); return d; };
      this.rows = [row('To begin with', BASE), ...C.why.map((r) => row(r.say, sign(r.n)))]; e.append(...this.rows); this.sum = document.createElement('strong'); e.append(this.sum); document.body.append(e); this.told = 0; this.shown = -1;
    }
    const k = C.stage === 'lay' ? C.eggCount / C.count : 1, want = Math.min(this.rows.length, Math.floor(k * (this.rows.length + 0.6) + 0.35));
    while (this.told < want) { this.rows[this.told].classList.add('on'); if (this.told) G.audio.note(Math.min(9, this.told + 1), 0.1); this.told++; }
    if (this.shown !== C.eggCount) { this.shown = C.eggCount; this.sum.textContent = `${C.eggCount} ${C.eggCount === 1 ? 'egg' : 'eggs'}`; }
    this.el.classList.toggle('on', C.eggCount > 0 && this.shot === 'hole' && G.state === 'play' && (C.stage === 'lay' || (C.stage === 'cover' && C.prog <= 0.6)));
    // (to the right of the hole and of her shell, wherever the lens is. In a window with no room there it is smaller, and at the very edge)
    const w = innerWidth / innerHeight < 1.45 ? 0.8 : 1; if (w !== this.wide) { this.wide = w; this.el.style.fontSize = `${15 * w}px`; this.el.style.width = `${248 * w}px`; }
    _v.copy(this.kit.pos).project(G.camera); const at = ((_v.x + 1) / 2) * innerWidth, x = clamp(Math.max(at + innerHeight * 0.27, at + (innerWidth - at) * 0.4), 20, innerWidth - 248 * w - 20), y = clamp(((1 - _v.y) / 2) * innerHeight, 170, innerHeight - 190);
    this.el.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px) translateY(-50%)`;
  }
}
