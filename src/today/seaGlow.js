// Living light in the waves on a dark night. What breaks lights up by itself (water.js); what is stirred by hand is remembered here: a small
// square of the sea round her, 128 by 128, into which every flipper, shell, wheel and board that moves through the top of the water writes a
// little light, and which forgets within a second. The water's shader reads it. Nobody else writes uBio: who wants more light asks want().
import { Part } from '../core/part.js';
import { TUNE } from '../tuning.js';
import { clamp, smoothstep, TAU } from '../core/util.js';
import { surfaceHeight } from '../world/water.js';
import { beachY } from '../world/terrain.js';

const N = 128, NEAR = 24;
// (toward its rim it fades to nothing: the shader reads the last row on and on, and a light in it was a straight line to the horizon)
const RIM = Float32Array.from({ length: N * N }, (_, i) => { const x = i % N, z = Math.floor(i / N), d = Math.min(x, z, N - 1 - x, N - 1 - z); return smoothstep(1, 9, d); });

export class SeaGlow extends Part {
  static id = 'glow';
  constructor(game) { super(game); this.f = new Float32Array(N * N); this.g = new Float32Array(N * N); this.ix = this.iz = 0; this.size = 0; this.k = 0; this.asked = 0; this.dirty = false; this.drops = 0; this.tint = { r: 0.02, g: 0.3, b: 1 }; }

  // an outing of its own wants the sea to shine (0 to 1), whatever the sun says
  want(k) { this.asked = clamp(k, 0, 1); }
  rest() { this.asked = 0; this.k = 0; this.dark(); }
  onChapter(i, soft) { if (!soft) this.wipe(); }

  get by() { const S = this.game.skyfx, F = TUNE.glow, el = Math.asin(clamp(S.sunW.y, -1, 1)) * 360 / TAU; return smoothstep(F.sun[0], F.sun[1], el) * (S.moonW.y > 0.12 ? F.moon : F.dark); }
  wipe() { this.f.fill(0); this.dirty = true; }
  dark() { const w = this.game.water; if (!w || !w.uniforms.uStir) return; w.uniforms.uBio.value = 0; if (this.dirty) { this.f.fill(0); this.send(w); this.dirty = false; } }
  send(w) { const d = w.uniforms.uStir.value.image.data, f = this.f; for (let i = 0; i < d.length; i++) d[i] = Math.min(255, f[i] * RIM[i] * 255); w.uniforms.uStir.value.needsUpdate = true; }

  late(dt) {
    const G = this.game, w = G.water, F = TUNE.glow; if (!w || !w.uniforms.uStir) return;
    const want = Math.max(this.by, F.outing * this.asked); this.k += (want - this.k) * Math.min(1, dt * 1.5); if (want === 0 && this.k < 0.002) this.k = 0;
    if (this.k <= 0) { this.dark(); return; }
    const u = w.uniforms, P = G.player, size = P.size < 0.9 ? F.field[0] : F.field[1], cell = size / N; u.uBio.value = this.k;
    if (size !== this.size) { this.size = size; this.f.fill(0); this.ix = Math.round(P.pos.x / cell); this.iz = Math.round(P.pos.z / cell); }
    this.follow(Math.round(P.pos.x / cell), Math.round(P.pos.z / cell));
    const keep = Math.exp(-dt / F.fade), f = this.f; let any = false; for (let i = 0; i < f.length; i++) if (f[i] > 0) { f[i] = f[i] < 0.004 ? 0 : f[i] * keep; any = true; }
    for (const p of G.players) if (p.visible !== false && p.pos) any = this.turtle(p, dt) || any;
    any = this.others() || any;
    u.uStirAt.value.set(this.ix * cell, this.iz * cell, 1 / size);
    if (any || this.dirty) this.send(w); this.dirty = any;
  }

  // the square goes along with her in whole cells, so that what shines stays where it is in the sea
  follow(ix, iz) {
    const dx = ix - this.ix, dz = iz - this.iz; if (!dx && !dz) return; this.ix = ix; this.iz = iz; this.dirty = true;
    const a = this.f, b = this.g; b.fill(0);
    if (Math.abs(dx) < N && Math.abs(dz) < N) for (let z = Math.max(0, -dz); z < Math.min(N, N - dz); z++) { const x0 = Math.max(0, -dx), x1 = Math.min(N, N - dx); if (x1 > x0) b.set(a.subarray((z + dz) * N + x0 + dx, (z + dz) * N + x1 + dx), z * N + x0); }
    this.f = b; this.g = a;
  }

  // a soft spot of light, r wide, or a ring of it
  dab(x, z, r, k, ring = 0) {
    const cell = this.size / N, cx = x / cell - this.ix + N / 2 - 0.5, cz = z / cell - this.iz + N / 2 - 0.5, R = Math.max(1.2, r / cell), W = R + (ring ? 2 : 0), f = this.f;
    if (k <= 0 || cx < -W || cz < -W || cx > N + W || cz > N + W) return;
    for (let j = Math.max(1, Math.ceil(cz - W)); j <= Math.min(N - 2, cz + W); j++) for (let i = Math.max(1, Math.ceil(cx - W)); i <= Math.min(N - 2, cx + W); i++) {
      const d = Math.hypot(i - cx, j - cz) / R, v = k * (ring ? Math.max(0, 1 - Math.abs(d - 1) * R * 0.6) : Math.max(0, 1 - d * d)); if (v > f[j * N + i]) f[j * N + i] = v;
    }
  }

  // a turtle in the top of the water: both front flippers as they sweep, and the edge of her shell where it parts the sheet
  turtle(P, dt) {
    const G = this.game, S = P.size, x = P.pos.x, z = P.pos.z; if (Math.abs(x) > 400) return false;
    const top = surfaceHeight(x, z, G.time), land = P.mode === 'land', deep = land ? top - beachY(x, z) : top - P.pos.y;
    if (land ? deep < 0.015 : deep > 0.3 + 0.7 * S || deep < -0.4 - S) return false;
    const v = P.vel ? Math.hypot(P.vel.x, P.vel.z) : 0, go = smoothstep(0.12, 1.4, v); if (go <= 0.01) return false;
    const c = Math.cos(P.yaw), s = Math.sin(P.yaw), beat = (P.stroke || 0) * TAU; let hit = false;
    for (const e of [-1, 1]) {
      const a = beat + (land && e > 0 ? Math.PI : 0), k = Math.max(0, Math.sin(a)), out = e * S * (0.62 + 0.2 * k), on = S * (0.3 + 0.35 * Math.cos(a));
      const fx = x + c * out + s * on, fz = z - s * out + c * on; this.dab(fx, fz, 0.07 + 0.2 * S, go * (0.3 + 0.7 * k));
      if (k > 0.5) { hit = true; if (P === G.player && (this.drops -= dt * 26 * go) < 0) { this.drops = Math.random(); this.throw(fx, top, fz, S); } }
    }
    this.dab(x + s * S * 0.3, z + c * S * 0.3, 0.55 * S, go * 0.32, 1); return hit || go > 0.01;
  }
  // drops of light off her flipper. (By night the picture is balanced for the moon: taken off again, so that blue stays blue)
  throw(x, y, z, S) {
    const w = this.game.skyfx.wb, a = 0.03 / Math.max(w.x, 0.2), b = 0.34 / Math.max(w.y, 0.2), c = 1 / Math.max(w.z, 0.2), m = Math.max(a, b, c), T = this.tint; T.r = a / m; T.g = b / m; T.b = c / m;
    this.game.particles.glow.burst({ x, y: y + 0.03, z }, 2, 0.35 + 0.5 * S, 0.6, 0.018 + 0.016 * Math.min(S, 2), T, 0.45);
  }

  // her brothers and sisters, and whatever has wheels
  others() {
    const G = this.game, P = G.player, half = this.size * 0.55; let n = 0;
    if (G.crowd && G.crowd.agents) for (const a of G.crowd.agents) {
      if (!a.active || n >= NEAR || a.state === 'taken') continue; const p = a.pos; if (Math.abs(p.x - P.pos.x) > half || Math.abs(p.z - P.pos.z) > half || p.z > 9) continue;
      const top = surfaceHeight(p.x, p.z, G.time); if (top - beachY(p.x, p.z) < 0.015 || Math.abs(top - p.y) > 0.35) continue;
      const q = this.beat = ((this.beat || 0) + 0.37) % 1; this.dab(p.x, p.z, 0.2, 0.3 + 0.25 * q); n++;
    }
    const T = G.parts.traffic, Q = T && T.quad && T.quad.state; if (Q && Q.active) for (const h of Q.wheels) if (h.onGround && surfaceHeight(h.x, h.z, G.time) - beachY(h.x, h.z) > 0.015) { this.dab(h.x, h.z, h.width, 0.9); n++; }
    return n > 0;
  }
}
