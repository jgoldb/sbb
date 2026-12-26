// Small AABB tree over triangles, queried by sphere. No allocation while querying.
export class TriBVH {
  /** @param {Float64Array} tris 9 numbers per triangle */
  constructor(tris) {
    this.tris = tris;
    const n = tris.length / 9;
    this.count = n;
    this.order = new Int32Array(n);
    const cen = new Float64Array(n * 3);
    for (let i = 0; i < n; i++) {
      this.order[i] = i;
      for (let k = 0; k < 3; k++) cen[i * 3 + k] = (tris[i * 9 + k] + tris[i * 9 + 3 + k] + tris[i * 9 + 6 + k]) / 3;
    }
    const maxNodes = Math.max(1, 2 * n);
    this.box = new Float64Array(maxNodes * 6);
    this.a = new Int32Array(maxNodes); // left child, or first triangle
    this.b = new Int32Array(maxNodes); // right child, or -(triangle count)
    this.nodes = 0;
    this.stack = new Int32Array(64);
    if (n) this.#build(0, n, cen);
  }

  #build(lo, hi, cen) {
    const id = this.nodes++, T = this.tris, o = this.order, B = this.box;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    let c0 = [Infinity, Infinity, Infinity], c1 = [-Infinity, -Infinity, -Infinity];
    for (let i = lo; i < hi; i++) {
      const t = o[i] * 9;
      for (let v = 0; v < 9; v += 3) {
        const x = T[t + v], y = T[t + v + 1], z = T[t + v + 2];
        if (x < x0) x0 = x; if (y < y0) y0 = y; if (z < z0) z0 = z;
        if (x > x1) x1 = x; if (y > y1) y1 = y; if (z > z1) z1 = z;
      }
      for (let k = 0; k < 3; k++) { const c = cen[o[i] * 3 + k]; if (c < c0[k]) c0[k] = c; if (c > c1[k]) c1[k] = c; }
    }
    B.set([x0, y0, z0, x1, y1, z1], id * 6);
    if (hi - lo <= 4) { this.a[id] = lo; this.b[id] = -(hi - lo); return id; }
    const ext = [c1[0] - c0[0], c1[1] - c0[1], c1[2] - c0[2]];
    const ax = ext[0] > ext[1] ? (ext[0] > ext[2] ? 0 : 2) : ext[1] > ext[2] ? 1 : 2;
    const sub = Array.from(o.subarray(lo, hi)).sort((p, q) => cen[p * 3 + ax] - cen[q * 3 + ax] || p - q);
    o.set(sub, lo);
    const mid = (lo + hi) >> 1;
    this.a[id] = this.#build(lo, mid, cen);
    this.b[id] = this.#build(mid, hi, cen);
    return id;
  }

  /** Writes indices of triangles whose box is within r of the point; returns how many. */
  query(x, y, z, r, out, max) {
    if (!this.count) return 0;
    const B = this.box, st = this.stack;
    let sp = 0, n = 0;
    st[sp++] = 0;
    while (sp) {
      const id = st[--sp], k = id * 6;
      if (x + r < B[k] || y + r < B[k + 1] || z + r < B[k + 2] || x - r > B[k + 3] || y - r > B[k + 4] || z - r > B[k + 5]) continue;
      if (this.b[id] < 0) {
        const lo = this.a[id], hi = lo - this.b[id];
        for (let i = lo; i < hi && n < max; i++) out[n++] = this.order[i];
      } else { st[sp++] = this.b[id]; st[sp++] = this.a[id]; }
    }
    return n;
  }
}
