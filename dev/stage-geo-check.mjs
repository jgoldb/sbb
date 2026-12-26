// node dev/stage-geo-check.mjs : winding, NaN and floor-match checks for the stage geometry helpers.
import { Geo, rng, turned, tube, beam, fracture, writeLump, basis } from '../src/render/stage/geo.js';
import * as SF from '../src/render/stage/surface.js';
const chk = (name, f) => {
  const g = new Geo(64); f(g); let bad = 0, nan = 0, deg = 0;
  const P = g.pos, N = g.nor;
  for (let i = 0; i < g.n * 3; i++) if (!Number.isFinite(P[i] + N[i])) nan++;
  for (let i = 0; i < g.ni; i += 3) {
    const [a, b, c] = [g.idx[i] * 3, g.idx[i + 1] * 3, g.idx[i + 2] * 3], e = [0, 1, 2].map((k) => P[b + k] - P[a + k]), q = [0, 1, 2].map((k) => P[c + k] - P[a + k]);
    const n = [e[1] * q[2] - e[2] * q[1], e[2] * q[0] - e[0] * q[2], e[0] * q[1] - e[1] * q[0]], l = Math.hypot(...n);
    if (l < 1e-9) { deg++; continue; }
    const m = [0, 1, 2].map((k) => N[a + k] + N[b + k] + N[c + k]); if ((n[0] * m[0] + n[1] * m[1] + n[2] * m[2]) / l < -0.05) bad++;
  }
  console.log(name.padEnd(16), 'tris', g.ni / 3, 'verts', g.n, 'flipped', bad, 'nan', nan, 'degenerate', deg);
};
const r = rng(4);
chk('turned', (g) => turned(g, [[0, 0], [1, 0], [1, 1], [0.6, 1.5], [0, 1.5]]));
chk('tube', (g) => tube(g, [[0, 0, 0], [0, 1, 0], [0.3, 2, 0], [1, 2.5, 0.4]], 0.1));
chk('beam', (g) => beam(g, 0, 0, 0, 1, 2, 3, 0.02));
chk('lump', (g) => { for (let i = 0; i < 9; i++) writeLump(g, fracture(r, 1, 0.7, 0.8), [0, 0, 0], ...basis(r), 1); });
const pts = [[0, 0, 0], [0, 0, -8], [6, 2, -16], [14, 1, -18]];
for (const d of [{ shape: 'box', size: [6, 1, 8] }, { shape: 'disc', r: 4, inner: 1 }, { shape: 'lathe', profile: [[0, 0], [2, 0.3], [5, 1.8]] }, { shape: 'poly', outline: [[-3, -3], [4, -3], [4, 3], [0, 1], [-3, 3]], holes: [[[-1, -1], [1, -1], [1, 0], [-1, 0]]] },
  { shape: 'track', points: pts, width: 4 }, { shape: 'track', points: pts, width: 3, smooth: false }, { shape: 'pipe', points: pts, radius: 3 }, { shape: 'field', size: [10, 8], fn: (x, z) => Math.sin(x) * 0.4 + z * 0.05 }]) {
  const c = SF.chartOf(d), cl = SF.clipper(c.kind === 'pipe' ? c.region : c.inner(0.4)), [x0, y0, x1, y1] = cl.box, cells = [];
  for (let x = x0; x < x1; x += 0.8) for (let y = y0; y < y1; y += 0.6) cells.push([[x, y], [x + 0.8, y], [x + 0.8, y + 0.6], [x, y + 0.6]]);
  chk(d.shape + ' cells', (g) => SF.lay(g, c, cl, cells, r, { thick: 0.1 }));
  chk(d.shape + ' bedding', (g) => SF.bedding(g, c, cl));
  chk(d.shape + ' blocks', (g) => { for (const q of c.runs) { const L = SF.lengths(q, r, 0.5, 0.9); for (let i = 1; i < L.length; i++) SF.block(g, q, r, L[i - 1], L[i], -0.3, 0.02, -0.25, 0, { faces: 'tobi' }); } });
}
