// GPU frame timing with EXT_disjoint_timer_query_webgl2. Queries resolve a few
// frames late, so results are polled each frame and smoothed. Falls back to
// null when the extension is missing (callers then use CPU frame time).
export class GpuTimer {
  constructor(gl) {
    this.gl = gl;
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.pool = [];
    this.pending = [];
    this.active = null;
    this.last = null;
    this.avg = null;
    this.samples = 0;
  }

  get available() { return !!this.ext; }

  begin() {
    if (!this.ext || this.active || this.pending.length > 6) return;
    const gl = this.gl;
    const q = this.pool.pop() || gl.createQuery();
    gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q);
    this.active = q;
  }

  end() {
    if (!this.active) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.pending.push(this.active);
    this.active = null;
  }

  // Collect finished queries. Returns the newest GPU time in ms, or null.
  poll() {
    if (!this.ext) return null;
    const gl = this.gl;
    let got = null;
    while (this.pending.length) {
      const q = this.pending[0];
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
      this.pending.shift();
      const disjoint = gl.getParameter(this.ext.GPU_DISJOINT_EXT);
      if (!disjoint) {
        got = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
        this.last = got;
        this.avg = this.avg === null ? got : this.avg + (got - this.avg) * 0.08;
        this.samples++;
      }
      this.pool.push(q);
    }
    return got;
  }
}
