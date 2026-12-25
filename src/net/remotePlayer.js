// The other player's turtle: the same model and animation as the local one, driven
// by network snapshots instead of input. Rendered a tenth of a second in the past and
// interpolated, so her motion is smooth however unevenly the packets arrive.
import { Player } from '../player/player.js';
import { wrapAngle, lerp } from '../core/util.js';

const DELAY = 110; // ms
const MODES = ['land', 'swim', 'air', 'locked'];
const lerpA = (a, b, t) => a + wrapAngle(b - a) * t;

export class RemotePlayer extends Player {
  constructor(game, species, slot) {
    super(game, species);
    this.remote = true;
    this.slot = slot;
    this.control = false;
    this.buf = [];
    this.clockOff = null; // local performance.now() minus sender time
    this.name = '';
    this.strokeLocal = 0;
    this.stale = 0;
    this.shy = false; // she just got away from something: hunters leave her be for a while
    this.ctl = false; // she is in her own hands (not held, not being carried back to a checkpoint)
  }

  push(s) {
    const now = performance.now();
    const off = now - s[1];
    // the smallest offset seen is the best estimate of the true clock difference
    this.clockOff = this.clockOff === null ? off : Math.min(off, this.clockOff + 0.02);
    const last = this.buf[this.buf.length - 1];
    if (last && s[0] <= last[0] && s[0] > last[0] - 1000) return; // old or duplicate (a big backward jump is a reload)
    if (last && s[0] < last[0]) this.buf.length = 0;
    this.buf.push(s); this.out = !!(s[16] & 1024);
    if (this.buf.length > 30) this.buf.shift();
    this.stale = 0;
  }

  update(dt) {
    this.stale += dt;
    const B = this.buf;
    if (B.length) {
      const t = performance.now() - this.clockOff - DELAY;
      let i = B.length - 1;
      while (i > 0 && B[i - 1][1] > t) i--;
      const b = B[i], a = B[Math.max(0, i - 1)];
      let k = b[1] > a[1] ? (t - a[1]) / (b[1] - a[1]) : 1;
      // past the newest snapshot: coast on her velocity for a moment, then hold
      const ahead = Math.max(0, Math.min(0.25, (t - b[1]) / 1000));
      k = Math.max(0, Math.min(1, k));
      const far = Math.hypot(b[2] - a[2], b[3] - a[3], b[4] - a[4]) > 12; // teleport: do not sweep across the map
      if (far) k = 1;
      this.prevPos.copy(this.pos);
      this.pos.set(lerp(a[2], b[2], k) + b[13] * ahead * (k >= 1 ? 1 : 0), lerp(a[3], b[3], k) + b[14] * ahead * (k >= 1 ? 1 : 0), lerp(a[4], b[4], k) + b[15] * ahead * (k >= 1 ? 1 : 0));
      this.yaw = lerpA(a[5], b[5], k); this.pitch = lerpA(a[6], b[6], k); this.roll = lerpA(a[7], b[7], k);
      this.mode = MODES[b[8]] || 'locked';
      this.growth = lerp(a[9], b[9], k);
      // the stroke phase wraps: follow it forward
      let dp = b[10] - a[10]; if (dp < -0.5) dp += 1; if (dp > 0.5) dp -= 1;
      this.stroke = a[10] + dp * k;
      this.amp = lerp(a[11], b[11], k); this.glide = lerp(a[12], b[12], k);
      this.vel.set(b[13], b[14], b[15]);
      const f = b[16];
      this.visible = !!(f & 1); this.alive = !!(f & 2); this.entangled = f & 4 ? {} : null; this.grabbed = !!(f & 8); this.digging = !!(f & 16); this.eggs = !!(f & 32); this.atSurface = !!(f & 64); this.reach = !!(f & 128);
      this.shy = !!(f & 256); this.ctl = !!(f & 512);
      this.aimYaw = lerpA(a[17], b[17], k); this.aimPitch = lerpA(a[18], b[18], k);
      this.displayScale = b[19] || 1;
      this.yawRate = wrapAngle(b[5] - a[5]) / Math.max(0.03, (b[1] - a[1]) / 1000);
    }
    // (the window that moves the hunters asks this of her as it asks it of its own turtle)
    this.invuln = this.shy || !this.ctl ? 1 : 0;
    this.syncModel(dt);
  }

  dispose() { this.game.scene.remove(this.model.group); }
}
