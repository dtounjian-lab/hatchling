// Round what lies in her way. A grown turtle is as wide as the gaps between the stones of the wrack line, and each stone pushes her straight back
// from its middle: between two or three of them she paddled on the spot until somebody thought of a hard turn. Here the stones before her are
// taken together: what is too narrow for her is shut, and she goes past the whole of it on the side that is nearer, without being told. Pure
// numbers (tools/stones-test.mjs). Used by chapters/nesting.js through player.bend
const TAU = Math.PI * 2, wrap = (a) => a - TAU * Math.round(a / TAU);
const LOOK = 6.5, PAD = 0.1, KEEP = 0.8; // how far ahead she sees them, how much room she leaves, and for how many seconds she stays on the side she has taken

export class Around {
  constructor(list) { this.list = list; this.side = 0; this.want = 0; this.free = 9; this.mark = null; }

  // want: the way she would go (atan2(x, z)), r: how wide she is. Gives the way that is open
  turn(want, x, z, r, dt) {
    const I = (this.I ||= []); I.length = 0;
    for (const o of this.list()) {
      const dx = o.x - x, dz = o.z - z, m = o.r + r + PAD; if (!(o.r > 0.02) || Math.abs(dx) > m + LOOK || Math.abs(dz) > m + LOOK) continue;
      const d = Math.hypot(dx, dz); if (d > m + LOOK || d < 1e-3) continue;
      const c = wrap(Math.atan2(dx, dz) - want), h = d > m ? Math.asin(m / d) : Math.PI / 2 + Math.min(0.5, (m - d) * 2); I.push(c - h, c + h);
    }
    // (everything that hangs together with what is right before her)
    let lo = 0, hi = 0, shut = false;
    for (let i = 0; i < I.length; i += 2) if (I[i] < 0 && I[i + 1] > 0) { shut = true; lo = Math.min(lo, I[i]); hi = Math.max(hi, I[i + 1]); }
    if (!shut) { this.free += dt; if (this.free > KEEP) { this.side = 0; this.mark = null; } return want; }
    for (let more = true; more;) { more = false; for (let i = 0; i < I.length; i += 2) for (const t of [-TAU, 0, TAU]) { const a = I[i] + t, b = I[i + 1] + t; if (a >= hi || b <= lo || (a >= lo && b <= hi)) continue; lo = Math.min(lo, a); hi = Math.max(hi, b); more = true; } if (hi - lo > TAU) break; }
    // (whoever steers to one side of it means that side)
    if (this.side && Math.abs(wrap(want - this.want)) > 0.25) this.side = 0; this.free = 0; if (!this.side) { this.side = hi <= -lo ? 1 : -1; this.want = want; }
    // (and should that side lead nowhere all the same, she takes the other one)
    const M = this.mark; if (!M || Math.hypot(x - M.x, z - M.z) > 0.5) this.mark = { x, z, t: 0 }; else if ((M.t += dt) > 0.9) { this.side = -this.side; this.mark = null; }
    return hi - lo > TAU ? want + this.side * 1.6 : want + (this.side > 0 ? hi : lo);
  }
}
