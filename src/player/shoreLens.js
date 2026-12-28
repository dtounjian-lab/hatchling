// The lens where the beach meets the sea. On the sand it rides low behind her, out on the water it floats over the waves; between the two
// it goes from one to the other by WHERE she is (how deep the sea is there when it lies still), never by whether a wave happens to be over
// her: whoever plays in the wash is not rocked to and fro. Over the water it has a height of its own. A wave is a sum, so the lens knows
// the next one: it rises before the crest is there and is never washed over. Numbers: tune/shore.js, lens
import { surfaceHeight } from '../world/water.js';
import { stillDepth } from '../world/shoreline.js';
import { groundHeight } from '../world/terrain.js';
import { clamp, damp, lerp, smoothstep } from '../core/util.js';
import { TUNE } from '../tuning.js';

export class ShoreLens {
  constructor() { this.on = false; this.share = 0; this.top = 0; this.y = null; this.vy = 0; this.meanT = 0; this.sideT = 9; }

  // Before the lens is placed. rig.lensUnder is decided here while she is in the shallows. (place: at once, not eased)
  step(dt, P, t, rig, place) {
    const S = P.shore, T = TUNE.shore.lens;
    const on = !!S && S.on && !rig.noClip && !rig.inside;
    if (!on) { this.on = false; this.y = null; this.share = P.mode === 'land' || P.mode === 'locked' ? 0 : 1; this.top = 0; return; }
    if (!this.on) place = true;
    if (place) this.push = null;
    this.on = true;
    const { x, z } = P.pos, still = stillDepth(x, z), size = P.size;
    const want = smoothstep(T.z0, T.z1, still);
    this.share = place ? want : this.share + clamp(want - this.share, -dt / 0.9, dt / 0.9);
    // how much of it is this lens's own, and how much the one of the open sea
    const top = smoothstep(T.to, T.from, z); this.top = place ? top : this.top + clamp(top - this.top, -dt / 0.9, dt / 0.9);
    // above or below: only a turtle that means to dive takes the lens with her
    const low = S.level.y - P.pos.y;
    this.sideT += dt;
    if (P.mode === 'swim') {
      const wish = S.dive || P.aimPitch < T.nose;
      let sub;
      // (out here she goes where she looks, and the lens with her. How deep she is without the waves counts as well: swimming on level just under them she was a hand
      // deep in every trough and an arm deep under every crest, and the lens went down, up and down again within three seconds)
      const deep = -P.pos.y, up = Math.max(size * 0.26, 0.24), down = Math.max(size * 0.46, 0.44);
      if (z < -40) sub = rig.lensUnder ? low > up || deep > (up + down) / 2 : low > down && deep > down && (wish || S.up < 0.5);
      else sub = rig.lensUnder ? low > Math.max(size * 0.26, 0.2) && (wish || low > 0.45) : wish && low > T.down && still > T.deep;
      if (S.wave) sub = false; // (on a wave nobody dives)
      this.meanT = sub !== !!rig.lensUnder ? this.meanT + dt : 0; if (place && sub !== !!rig.lensUnder) { rig.lensUnder = sub; this.meanT = 0; }
      if (this.meanT > (sub ? (z < -40 ? 0.3 : T.downFor) : z < -40 ? 0.6 : 0.12) && this.sideT > (S.wave || still < 0.9 || (sub && (wish || low > down * 2.2)) ? 0.9 : T.side)) { rig.lensUnder = sub; this.sideT = 0; this.meanT = 0; } // (a dip is no change of side: once through it stays there a while)
    } else if (rig.lensUnder && !rig.hops(P)) { rig.lensUnder = false; this.sideT = 0; }
  }

  // The picture on the water, into des (where) and look (at what). grown: 0 a hatchling, 1 a big turtle
  frame(P, dt, t, des, look, grown, place) {
    const T = TUNE.shore.lens, S = P.shore, size = P.size, s = Math.sin(P.aimYaw), c = Math.cos(P.aimYaw), a = clamp(P.aimPitch, -1.1, 0.8);
    // (two of them side by side on one wave: it looks at the middle between them, from far enough back to have both)
    const B = S.wave && S.wave.beside, N = (this.mid ||= { x: 0, z: 0, back: 0 }), two = B ? Math.hypot(B.x - P.pos.x, B.z - P.pos.z) : 0;
    N.x = damp(N.x, B ? clamp(B.x - P.pos.x, -3, 3) / 2 : 0, place ? 60 : 1.6, dt); N.z = damp(N.z, B ? clamp(B.z - P.pos.z, -1.5, 1.5) / 2 : 0, place ? 60 : 1.6, dt); N.back = damp(N.back, B ? Math.max(0, (two / 2 + 0.55) * 1.25 - size * T.back) : 0, place ? 60 : 1.6, dt);
    const back = size * lerp(T.back, 3.4, grown) + N.back, above = lerp(T.above, size * 0.7 + 0.35, grown);
    des.x = P.pos.x + N.x - s * back; des.z = P.pos.z + N.z - c * back;
    // (looking down it rises a little, looking up it comes down toward the water)
    const on = (this.rideK = place ? 0 : damp(this.rideK || 0, S.wave ? 1 : 0, 1.8, dt));
    let want = S.level.y + Math.max(T.clear + 0.05, above - a * back * 0.45) + T.ride * on;
    // (it goes on with her while the wave comes: where it will be then is what counts)
    if (place || !this.at) { (this.at ||= { x: 0, z: 0, vx: 0, vz: 0 }).x = P.pos.x; this.at.z = P.pos.z; this.at.vx = this.at.vz = 0; }
    const A = this.at; if (dt > 0) { A.vx = damp(A.vx, clamp((P.pos.x - A.x) / dt, -6, 6), 5, dt); A.vz = damp(A.vz, clamp((P.pos.z - A.z) / dt, -6, 6), 5, dt); A.x = P.pos.x; A.z = P.pos.z; }
    for (const q of T.soon) want = Math.max(want, surfaceHeight(des.x + A.vx * q, des.z + A.vz * q, t + q) + T.clear);
    // a height of its own: drawn toward where it should be, never fast, and never stopping dead
    if (this.y === null || place || Math.abs(want - this.y) > 4) { this.y = want; this.vy = 0; }
    else {
      const w = 5.5, acc = (want - this.y) * w * w - this.vy * 2 * w;
      this.vy = clamp(this.vy + acc * dt, -T.most, T.most); this.y += this.vy * dt;
    }
    des.y = this.y;
    const el = T.tilt - T.rideTilt * on + a * 0.8, D = back + size * 2.6;
    look.set(des.x + s * Math.cos(el) * D, des.y + Math.sin(el) * D, des.z + c * Math.cos(el) * D);
  }

  // Last of all: she stays in the picture. When the lens has risen for a wave that has not come to her yet, or a wave throws her back toward
  // it, it looks down after her, instead of losing her at the lower edge behind the meters.
  // (on the sand the picture is as it always was. look: moved)
  keep(cam, look, P, fov, dt) {
    const T = TUNE.shore.lens, dx = look.x - cam.x, dz = look.z - cam.z, h = Math.hypot(dx, dz); let need = 0;
    if (this.on && h > 1e-3) {
      const el = Math.atan2(look.y - cam.y, h), far = Math.max(P.size * 0.6, ((P.pos.x - cam.x) * dx + (P.pos.z - cam.z) * dz) / h);
      need = clamp(el - (fov * Math.PI / 360) * lerp(0.65, T.keep, Math.max(this.share, Math.min(1, (this.push || 0) / 0.05))) - Math.atan2(P.pos.y - cam.y, far), 0, 0.7);
    }
    // (a nod with weight to it: it sets out and comes to rest softly)
    const w = need > (this.dip ||= 0) ? 8 : 3; this.dipV = clamp((this.dipV || 0) + ((need - this.dip) * w * w - (this.dipV || 0) * 2 * w) * Math.min(dt, 0.05), -T.nod, T.nod); this.dip = Math.max(0, this.dip + this.dipV * dt);
    if (this.dip < 1e-4) return;
    look.y = cam.y + Math.tan(Math.max(-1.3, Math.atan2(look.y - cam.y, h) - this.dip)) * h;
  }

  // On the sand, low over the wash: high enough over whatever water is there, or will be in a moment. Eased up, eased down
  clear(des, look, dt, t) {
    // (it knows how long it has: the water of a wave that is here in a second lifts it over that whole second, and not all at once)
    const T = TUNE.shore.lens, g = groundHeight(des.x, des.z), was = this.push ?? null; let up = 0, v = -9;
    for (const q of T.soon) { const h = surfaceHeight(des.x, des.z, t + q), u = h > g + 0.002 ? Math.max(0, h + T.low - des.y) : 0; up = Math.max(up, u); if (was !== null) v = Math.max(v, (u - was) / (q * 0.8 + 0.05)); }
    if (was === null) { this.push = up; this.pushV = 0; }
    else { if (v < 0) v = Math.max(-T.most * 0.6, (up - was) * 4); this.pushV = damp(this.pushV || 0, Math.min(v, T.most), 16, dt); this.push = Math.max(0, was + this.pushV * dt); }
    des.y += this.push; look.y += this.push * T.along;
  }

  // What else goes with the lens, and would jump with her from land to swim (main.js knows only the one or the other): how far the shadows
  // reach, how soft the far picture is, the fine sand under the thin water, the foam she parts. Called after everything (play/beachcomb.js)
  picture(G, dt = 1 / 60) {
    // (the first swim: one sees down into the water round her. A little of it over the bare sand, where the sky on the water is the picture, all of it over the weed)
    const clear = G.water.uniforms.uClear, z = G.player.pos.z, first = this.on && G.atmos.firstSwim && G.player.mode !== 'land';
    clear.value = damp(clear.value, first ? this.share * this.top * smoothstep(-3, -9, z) * lerp(0.35, 1, smoothstep(-26, -40, z)) : 0, first ? 2 : 3, dt);
    if (!this.on) return;
    const P = G.player, size = P.size, k = this.share, cam = G.camera.position, under = G.atmos.underwater, D = G.post.dof;
    const small = clamp(1 - (size - 0.34) / 1.2, 0, 1), rad = lerp(clamp(size * 14, 4.5, 24), clamp(4 + size * 16, 5, 28), k);
    const f = (this.fwd ||= P.pos.clone()); G.camera.getWorldDirection(f); G.sunShadow.update(f.multiplyScalar(rad * 0.35).add(P.pos), rad, G.atmos.lightDir, under, Math.max(0, -cam.y));
    D.cocMaterial.worldFocusRange = lerp(lerp(60, 29, small), size * 12 + 14, k);
    if (!under) D.bokehScale = lerp((1.2 + 3 * small) * (1 - 0.8 * Math.max(G.atmos.night || 0, G.atmos.grade.gold || 0)), 0.3, k);
    const near = cam.y > -0.5 && cam.z > -9; G.terrain.updatePatch(near, near ? G.rig.look : cam, size);
    if (near && P.mode === 'swim') { G.debris.setScale(size / lerp(0.05, 1, Math.pow(P.growth, 0.85))); G.debris.update(G.rig.look, G.frozen); }
    const S = P.shore, wet = S.surf > P.pos.y - size * 0.05 ? 0.55 * clamp(P.amp ?? 0, 0, 1) : 0, body = G.water.uniforms.uBody.value;
    body.set(P.pos.x, P.pos.z, size * 1.15 + 0.22, lerp(wet, clamp(1.2 + P.pos.y / (0.5 + size * 0.4), 0, 1) * 0.92, S.sea));
  }
}
