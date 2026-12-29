// The other player's turtle: the same model and animation as the local one, driven
// by network snapshots instead of input. She is drawn a little in the past and interpolated, so her motion is smooth however
// unevenly the packets arrive. How far in the past goes by the line: a tenth of a second on a good one, as much as its
// unevenness asks for on a poor one. Her clock is never set, only run a little faster or slower, so nothing jumps when the line changes.
// While her line is down she hangs where she was (`away`), and hunters leave her be.
import { Player } from '../player/player.js';
import { Shore } from '../player/shore.js';
import { wrapAngle, lerp } from '../core/util.js';

const LEAST = 100, MOST = 450, SPARE = 18; // ms: how far in the past, at least and at most, and a little over what is needed
const SPAN = 5000; // ms of packets the line is judged by
const MODES = ['land', 'swim', 'air', 'locked'];
const lerpA = (a, b, t) => a + wrapAngle(b - a) * t;

export class RemotePlayer extends Player {
  constructor(game, species, slot) {
    super(game, species);
    this.remote = true;
    this.slot = slot;
    this.control = false;
    this.buf = [];
    this.offs = []; this.base = 0; this.delay = LEAST + 30; this.wantDelay = this.delay; this.playT = null; this.pace = 0; // (see push and clock)
    this.fix = [0, 0, 0]; this.at = [0, 0, 0]; this.wasDry = false;
    this.away = 0; // since when her line, or this one, is down (performance.now(), 0: it is up)
    this.name = '';
    this.strokeLocal = 0;
    this.stale = 0;
    this.shy = false; // she just got away from something: hunters leave her be for a while
    this.ctl = false; // she is in her own hands (not held, not being carried back to a checkpoint)
  }

  push(s) {
    const now = performance.now(), last = this.buf[this.buf.length - 1];
    if (last && s[0] <= last[0] && s[0] > last[0] - 1000 && !this.anew) return; // old or duplicate (a big backward jump is a reload, and so is any after her line was down: she stood still for up to a minute)
    this.anew = false;
    if (last && (s[0] < last[0] || s[1] < last[1])) { this.buf.length = 0; this.offs.length = 0; this.playT = null; }
    this.buf.push(s); this.out = !!(s[16] & 1024);
    if (this.buf.length > 60) this.buf.shift();
    this.stale = 0;
    // how late this one is, against the quickest of the last few seconds, and how unevenly they come
    const O = this.offs, off = now - s[1], gap = this.lastAt ? s[1] - this.lastAt : 0; this.lastAt = s[1];
    O.push([now, off, gap > 0 && gap < 1500 ? gap : 67]);
    while (O.length > 2 && now - O[0][0] > SPAN) O.shift();
    let base = 1e18; for (const o of O) if (o[1] < base) base = o[1];
    const need = O.map((o) => o[1] - base + o[2]).sort((x, y) => x - y);
    this.base = base; this.wantDelay = Math.max(LEAST, Math.min(MOST, need[Math.min(need.length - 1, Math.floor(need.length * 0.92))] + SPARE));
  }

  // her clock, as it is drawn: steered toward the right distance in the past, a tenth faster or slower at the most
  clock(now) {
    const real = Math.min(1000, now - (this.clockAt ?? now)); this.clockAt = now;
    // (further into the past quickly, when packets begin to come late; back again slowly)
    this.delay += Math.max(-real * 0.05, Math.min(real * 0.16, this.wantDelay - this.delay));
    const want = now - this.base - this.delay;
    if (this.playT === null || Math.abs(want - this.playT) > 900) { this.playT = want; this.pace = 0; return want; }
    const pace = Math.max(-0.15, Math.min(0.12, (want - this.playT - real) / 300)); this.pace += (pace - this.pace) * (1 - Math.exp(-real / 150));
    return (this.playT += real * (1 + this.pace));
  }

  update(dt) {
    this.stale += dt;
    const B = this.buf;
    if (B.length) {
      const t = this.clock(performance.now());
      let i = B.length - 1;
      while (i > 0 && B[i - 1][1] > t) i--;
      const b = B[i], a = B[Math.max(0, i - 1)];
      let k = b[1] > a[1] ? (t - a[1]) / (b[1] - a[1]) : 1;
      // past the newest snapshot: coast on her velocity, slower and slower, until she hangs still
      const over = Math.max(0, (t - b[1]) / 1000), ahead = 0.3 * (1 - Math.exp(-over / 0.3)), dry = over > 0;
      k = Math.max(0, Math.min(1, k));
      const far = Math.hypot(b[2] - a[2], b[3] - a[3], b[4] - a[4]) > 12; // teleport: do not sweep across the map
      if (far) k = 1;
      this.prevPos.copy(this.pos);
      // (between two of them along a curve that leaves the one and meets the other at her own speed, if that speed is what really
      // carried her: a straight line from each to the next has a kink fifteen times a second)
      const on = k >= 1 ? ahead : 0, F = this.fix, T = (b[1] - a[1]) / 1000;
      const true_ = !far && k < 1 && Math.hypot(b[2] - a[2] - (a[13] + b[13]) * T / 2, b[3] - a[3] - (a[14] + b[14]) * T / 2, b[4] - a[4] - (a[15] + b[15]) * T / 2) < 0.02 + 0.25 * Math.hypot(b[2] - a[2], b[3] - a[3], b[4] - a[4]);
      const k2 = k * k, k3 = k2 * k, h1 = k3 - 2 * k2 + k, h2 = 3 * k2 - 2 * k3, h3 = k3 - k2;
      const ax = (j) => (true_ ? a[j] + (b[j] - a[j]) * h2 + (a[j + 11] * h1 + b[j + 11] * h3) * T : lerp(a[j], b[j], k)) + b[j + 11] * on;
      const x = ax(2), y = ax(3), z = ax(4);
      // (the packets are back after a stretch without: from where she was drawn she is eased over to where she is)
      if (this.wasDry && b !== this.newest) { F[0] += this.at[0] - x; F[1] += this.at[1] - y; F[2] += this.at[2] - z; if (F[0] * F[0] + F[1] * F[1] + F[2] * F[2] > 144) F.fill(0); }
      if (far) F.fill(0);
      this.wasDry = dry; this.newest = b; const e = Math.exp(-dt * 6); F[0] *= e; F[1] *= e; F[2] *= e;
      this.at[0] = x; this.at[1] = y; this.at[2] = z;
      this.pos.set(x + F[0], y + F[1], z + F[2]);
      this.yaw = lerpA(a[5], b[5], k); this.pitch = lerpA(a[6], b[6], k); this.roll = lerpA(a[7], b[7], k);
      this.mode = MODES[b[8]] || 'locked';
      // (on the beach she stands on the sand as this window draws it: a rut is deep on High and only painted on Low)
      // (and where the wash runs over the sand, on the water: player/shore.js)
      const S = this.shore ||= new Shore(this); S.watch(dt, Math.min(0.5, this.delay / 1000));
      if (this.mode === 'land') { const d = S.ride(this.rideY()) + this.size * 0.062 - this.pos.y, near = Math.min(1, Math.max(0, (0.32 - Math.abs(d)) / 0.12)); this.pos.y += d * near; }
      this.growth = lerp(a[9], b[9], k);
      // the stroke phase wraps: follow it forward
      let dp = b[10] - a[10]; if (dp < -0.5) dp += 1; if (dp > 0.5) dp -= 1;
      this.stroke = a[10] + dp * k;
      this.amp = lerp(a[11], b[11], k); this.glide = lerp(a[12], b[12], k);
      this.vel.set(b[13], b[14], b[15]);
      const f = b[16];
      this.visible = !!(f & 1) && !(this.game.chapter && this.game.chapter.past); this.alive = !!(f & 2); this.entangled = f & 4 ? {} : null; this.grabbed = !!(f & 8); this.digging = !!(f & 16); this.eggs = !!(f & 32); this.atSurface = !!(f & 64); this.reach = !!(f & 128);
      this.shy = !!(f & 256); this.ctl = !!(f & 512);
      this.aimYaw = lerpA(a[17], b[17], k); this.aimPitch = lerpA(a[18], b[18], k);
      this.displayScale = b[19] || 1;
      this.yawRate = wrapAngle(b[5] - a[5]) / Math.max(0.03, (b[1] - a[1]) / 1000);
    }
    // (the window that moves the hunters asks this of her as it asks it of its own turtle)
    // (nobody is hunted, or shown as caught, while there is nobody at the other end)
    if (this.away || this.stale > 1.6) { this.ctl = false; if (this.away) { this.grabbed = false; this.entangled = null; } }
    this.invuln = this.shy || !this.ctl ? 1 : 0;
    this.syncModel(dt);
    if (this.game.inEgg) this.model.group.visible = false;
  }

  dispose() { this.game.scene.remove(this.model.group); }
}
