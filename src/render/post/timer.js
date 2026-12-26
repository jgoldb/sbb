// GPU timing. Uses EXT_disjoint_timer_query_webgl2 when the browser offers it.
// Queries come back a few frames late and are pooled, so nothing is allocated once warm.
export class GpuTimer {
  constructor(gl) { this.reset(gl); }

  /** Also called after a context restore: old query objects died with the old context. */
  reset(gl) {
    this.gl = gl;
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.pool = [];
    this.pending = [];
    this.active = null;
    this.ms = {};          // label -> smoothed milliseconds
    this.last = {};        // label -> newest single measurement
    this.fresh = 0;        // counts finished 'frame' queries
  }

  get available() { return this.ext !== null; }

  begin(label) {
    if (!this.ext || this.active || this.pending.length > 90) return;
    const e = this.pool.pop() ?? { q: this.gl.createQuery(), label: '' };
    if (!e.q) return;
    e.label = label;
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, e.q);
    this.active = e;
  }

  end() {
    if (!this.active) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.pending.push(this.active);
    this.active = null;
  }

  /** Forget the averages, and results still on their way. */
  clear() { for (const k in this.ms) { delete this.ms[k]; delete this.last[k]; } for (const e of this.pending) e.label = ''; }

  /** Collects finished queries. Call once a frame. */
  poll() {
    if (!this.ext || !this.pending.length) return;
    const gl = this.gl, bad = gl.getParameter(this.ext.GPU_DISJOINT_EXT);
    let n = 0;
    for (; n < this.pending.length; n++) {
      const e = this.pending[n];
      if (!gl.getQueryParameter(e.q, gl.QUERY_RESULT_AVAILABLE)) break;
      if (!bad && e.label) {
        const ms = gl.getQueryParameter(e.q, gl.QUERY_RESULT) / 1e6;
        const old = this.ms[e.label];
        this.last[e.label] = ms;
        this.ms[e.label] = old === undefined ? ms : old + (ms - old) * 0.1;
        if (e.label === 'frame') this.fresh++;
      }
      this.pool.push(e);
    }
    if (n) { this.pending.copyWithin(0, n); this.pending.length -= n; }
  }

  dispose() {
    for (const e of this.pool) this.gl.deleteQuery(e.q);
    for (const e of this.pending) this.gl.deleteQuery(e.q);
    this.pool.length = this.pending.length = 0;
  }
}
